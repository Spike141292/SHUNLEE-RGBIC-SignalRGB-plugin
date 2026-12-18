import { tcp } from "@SignalRGB/tcp";

export function Name() { return "SHUNLEE RGBIC"; }
export function Version() { return "0.1.0"; }
export function Type() { return "network"; }
export function DeviceType() { return "lightingcontroller"; }
export function Publisher() { return "Spike141292"; }
export function Size() { return [1, 20]; }
export function DefaultPosition() { return [0, 0]; }
export function DefaultScale() { return 8.0; }
export function ImageUrl() { return ICON_URL; }

const ICON_URL = "https://raw.githubusercontent.com/Spike141292/SHUNLEE-RGBIC-SignalRGB-plugin/main/assets/icon.svg";
const PORT = 5577;
const ZONES = 20;
const RETRY_MS = 4000;
const KEEPALIVE_MS = 10000;
const POWER_ON = [0x71, 0x23, 0x0F, 0xA3];
const POWER_OFF = [0x71, 0x24, 0x0F, 0xA4];

export function ControllableParameters() {
    return [
        {property:"LightingMode",group:"settings",label:"Lighting mode",type:"combobox",values:["Canvas","Forced"],default:"Canvas"},
        {property:"forcedColor",group:"settings",label:"Forced color",type:"color",min:"0",max:"360",default:"#00D9FF"},
        {property:"ZoneMode",group:"settings",label:"Zone mode",type:"combobox",values:["Uniform","20 zones (experimental)"],default:"Uniform"},
        {property:"UpdateRate",group:"settings",label:"Update rate",type:"combobox",values:["5fps","8fps","10fps","15fps","20fps"],default:"8fps"},
        {property:"FlipDirection",group:"settings",label:"Reverse zones",type:"boolean",default:"false"},
        {property:"MaximumBrightness",group:"settings",label:"Maximum brightness (%)",type:"number",min:"1",max:"100",default:"100"},
        {property:"turnOffOnShutdown",group:"settings",label:"Turn off on shutdown",type:"boolean",default:"false"}
    ];
}

function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function flag(x) { return x === true || x === "true"; }
function config() {
    return {
        forced: typeof LightingMode !== "undefined" && LightingMode === "Forced",
        color: typeof forcedColor === "undefined" ? "#00D9FF" : forcedColor,
        multizone: typeof ZoneMode !== "undefined" && ZoneMode === "20 zones (experimental)",
        rate: clamp(parseInt(typeof UpdateRate === "undefined" ? "8" : UpdateRate, 10) || 8, 5, 20),
        flip: typeof FlipDirection !== "undefined" && flag(FlipDirection),
        max: clamp(Number(typeof MaximumBrightness === "undefined" ? 100 : MaximumBrightness) || 100, 1, 100),
        off: typeof turnOffOnShutdown !== "undefined" && flag(turnOffOnShutdown)
    };
}
function rgbToHsv(rgb, limit = 100) {
    const [r,g,b] = rgb.map(x => clamp(Number(x) || 0,0,255)/255);
    const max = Math.max(r,g,b), min = Math.min(r,g,b), delta = max-min;
    let h = 0;
    if (delta) {
        if (max === r) h = 60 * (((g-b)/delta)%6);
        else if (max === g) h = 60 * ((b-r)/delta+2);
        else h = 60 * ((r-g)/delta+4);
    }
    return [((Math.round(h)%360)+360)%360, Math.round(max ? delta/max*100 : 0), Math.round(max*limit)];
}
function hsvCell(hsv) {
    const h = clamp(Math.round(hsv[0]),0,359);
    return [0xA1,Math.floor(h/2),clamp(Math.round(hsv[1]),0,100) | ((h&1)<<7),clamp(Math.round(hsv[2]),0,100)];
}
function frame(cells, seq) {
    const payload = [0xE1,0x03,0x00,ZONES,0x00,0x00,ZONES];
    for (const cell of cells) payload.push(...cell);
    const packet = [0xB0,0xB1,0xB2,0xB3,0,1,(seq>>8)&255,seq&255,(payload.length>>8)&255,payload.length&255,...payload];
    packet.push(packet.reduce((a,b)=>a+b,0)&255);
    return packet;
}
function canvasCells(s) {
    const colors = [];
    if (s.forced) {
        const c = device.createColorArray(s.color,1,"Inline");
        const cell = hsvCell(rgbToHsv(c && c.length >= 3 ? [c[0],c[1],c[2]] : [0,0,0],s.max));
        return Array.from({length:ZONES},()=>cell);
    }
    for (let i=0;i<ZONES;i++) {
        const c = device.color(0,s.flip ? ZONES-1-i : i);
        colors.push(c && c.length >= 3 ? [c[0],c[1],c[2]] : [0,0,0]);
    }
    if (!s.multizone) {
        const avg = [0,1,2].map(ch=>Math.round(colors.reduce((sum,c)=>sum+c[ch],0)/ZONES));
        const cell = hsvCell(rgbToHsv(avg,s.max));
        return Array.from({length:ZONES},()=>cell);
    }
    return colors.map(c=>hsvCell(rgbToHsv(c,s.max)));
}

let socket = null, connected = false, connecting = false, stopping = false;
let lastAttempt = 0, lastFrame = 0, lastKey = "", sequence = 0x0238, power = null;
function disconnect() {
    const old = socket;
    socket = null;
    connected = false;
    connecting = false;
    power = null;
    if (old) { try { old.close(); } catch (_) {} }
}
function connect() {
    if (stopping || connected || connecting) return;
    lastAttempt = Date.now();
    connecting = true;
    try {
        const s = tcp.createSocket();
        socket = s;
        const lost = () => {
            if (socket !== s) return;
            connected = false; connecting = false; power = null;
        };
        s.on("connected", () => {
            if (socket !== s || stopping) return;
            connected = true; connecting = false; lastFrame = 0; lastKey = ""; power = null;
            device.log("SHUNLEE RGBIC connected: " + controller.ip + ":" + PORT);
        });
        s.on("disconnected",lost);
        s.on("error",err => { if (socket !== s) return; device.log("SHUNLEE TCP: " + err); lost(); });
        s.connect(controller.ip, PORT);
    } catch (e) { device.log("SHUNLEE connection failed: " + e); disconnect(); }
}

export function Initialize() {
    stopping = false; disconnect();
    device.setName(controller.name || "Office Acoustic Panels");
    device.setSize([1,ZONES]);
    device.setControllableLeds(Array.from({length:ZONES},(_,i)=>"Zone "+(i+1)),Array.from({length:ZONES},(_,i)=>[0,i]));
    connect();
}
export function Render() {
    if (stopping) return;
    const now = Date.now();
    if (!connected) {
        if (now-lastAttempt >= RETRY_MS) { disconnect(); connect(); }
        return;
    }
    const s = config();
    if (now-lastFrame < 1000/s.rate) return;
    const cells = canvasCells(s);
    const isBlack = cells.every(c=>c[3]===0);
    const key = cells.map(c=>c.join(",")).join(";");
    if (key === lastKey && now-lastFrame < KEEPALIVE_MS) return;
    try {
        if (isBlack) {
            if (power !== false) socket.send(POWER_OFF);
            power = false;
        } else {
            if (power !== true) { socket.send(POWER_ON); power = true; lastFrame = now; return; }
            sequence = (sequence+1)&65535;
            socket.send(frame(cells,sequence));
        }
        lastFrame = now; lastKey = key;
    } catch(e) { device.log("SHUNLEE write failed: "+e); disconnect(); }
}
export function Shutdown() {
    stopping = true;
    if (connected && socket && config().off) {
        try { socket.send(POWER_OFF); } catch (_) {}
    }
    disconnect();
}

class ShunleeController {
    constructor(ip) {
        this.id = ip; this.ip = ip; this.port = PORT;
        this.name = "SHUNLEE RGBIC - Acoustic Panels";
        this.zones = ZONES; this.announced = false;
    }
    announce() {
        if (this.announced) return;
        this.announced = true;
        service.updateController(this);
        service.announceController(this);
        service.log("SHUNLEE controller registered: "+this.ip);
    }
}
export function DiscoveryService() {
    this.IconUrl = ICON_URL;
    this.MDns = [];
    this.validIP = ip => /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split(".").every(x=>Number(x)<=255);
    this.saved = function() {
        try { const list=JSON.parse(service.getSetting("manual","devices") || "[]"); return Array.isArray(list)?list:[]; }
        catch (_) { return []; }
    };
    this.register = function(ip) {
        if (!this.validIP(ip)) return;
        if (service.getController(ip) === undefined) {
            const c = new ShunleeController(ip);
            service.addController(c);
            c.announce();
        }
    };
    this.Initialize = function() { for (const ip of this.saved()) this.register(ip); };
    this.forceDiscover = function(value) {
        const ip=String(value||"").trim();
        if (!this.validIP(ip)) { service.log("Invalid IPv4 address"); return; }
        const list=this.saved();
        if (!list.includes(ip)) { list.push(ip); service.saveSetting("manual","devices",JSON.stringify(list)); }
        this.register(ip);
    };
    this.forceDelete = function(ip) {
        for (const c of service.controllers) { if (c.obj.ip === ip) service.removeController(c); }
        service.saveSetting("manual","devices",JSON.stringify(this.saved().filter(x=>x!==ip)));
    };
    this.Update = function() {};
    this.Discovered = function() {};
}
