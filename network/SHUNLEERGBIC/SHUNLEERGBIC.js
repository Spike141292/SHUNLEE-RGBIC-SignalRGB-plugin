import udp from "@SignalRGB/udp";

export function Name() { return "SHUNLEE RGBIC"; }
export function Version() { return "0.3.0"; }
export function Type() { return "network"; }
export function DeviceType() { return "lightingcontroller"; }
export function Publisher() { return "Spike141292"; }
export function Size() { return [1, 14]; }
export function DefaultPosition() { return [0, 0]; }
export function DefaultScale() { return 8.0; }
export function ImageUrl() { return ICON_URL; }

const ICON_URL = "https://raw.githubusercontent.com/Spike141292/SHUNLEE-RGBIC-SignalRGB-plugin/main/assets/icon.png";
const PORT = 5577;
const ZONES = 20; // Fixed transport width observed in Surplife captures
const DEFAULT_IC_COUNT = 14;
const RELAY_PORT = 46829;
const KEEPALIVE_MS = 1000;
const POWER_ON = [0x71, 0x23, 0x0F, 0xA3];
const POWER_OFF = [0x71, 0x24, 0x0F, 0xA4];

export function ControllableParameters() {
    return [
        {property:"LightingMode",group:"settings",label:"Lighting mode",type:"combobox",values:["Canvas","Forced"],default:"Canvas"},
        {property:"forcedColor",group:"settings",label:"Forced color",type:"color",min:"0",max:"360",default:"#00D9FF"},
        {property:"ZoneMode",group:"settings",label:"Zone mode",type:"combobox",values:["Uniform","Per IC (configured)","20 zones (experimental)"],default:"Uniform"},
        {property:"ActiveICCount",group:"settings",label:"Active ICs (longest strip)",type:"number",min:"1",max:"20",default:"14"},
        {property:"DiagnosticMode",group:"settings",label:"IC test mode",type:"combobox",values:["Off","Single IC","RGB bands"],default:"Off"},
        {property:"TestIC",group:"settings",label:"Test IC (1-20)",type:"number",min:"1",max:"20",default:"1"},
        {property:"UpdateRate",group:"settings",label:"Update rate",type:"combobox",values:["5fps","8fps","10fps","15fps","20fps"],default:"8fps"},
        {property:"FlipDirection",group:"settings",label:"Reverse zones",type:"boolean",default:"false"},
        {property:"MaximumBrightness",group:"settings",label:"Maximum brightness (%)",type:"number",min:"1",max:"100",default:"100"},
        {property:"turnOffOnShutdown",group:"settings",label:"Turn off on shutdown",type:"boolean",default:"true"}
    ];
}

function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function flag(x) { return x === true || x === "true"; }
function config() {
    return {
        forced: typeof LightingMode !== "undefined" && LightingMode === "Forced",
        color: typeof forcedColor === "undefined" ? "#00D9FF" : forcedColor,
        multizone: typeof ZoneMode !== "undefined" && ZoneMode !== "Uniform",
        count: typeof ZoneMode !== "undefined" && ZoneMode === "20 zones (experimental)" ? ZONES : clamp(parseInt(typeof ActiveICCount === "undefined" ? DEFAULT_IC_COUNT : ActiveICCount,10) || DEFAULT_IC_COUNT,1,ZONES),
        diagnostic: typeof DiagnosticMode === "undefined" ? "Off" : DiagnosticMode,
        testIC: clamp(parseInt(typeof TestIC === "undefined" ? 1 : TestIC,10) || 1,1,ZONES),
        rate: clamp(parseInt(typeof UpdateRate === "undefined" ? "8" : UpdateRate, 10) || 8, 5, 20),
        flip: typeof FlipDirection !== "undefined" && flag(FlipDirection),
        max: clamp(Number(typeof MaximumBrightness === "undefined" ? 100 : MaximumBrightness) || 100, 1, 100),
        off: typeof turnOffOnShutdown === "undefined" || flag(turnOffOnShutdown)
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
    const count = s.count;
    const dark = hsvCell([0,0,0]);
    if (s.diagnostic === "Single IC") {
        // Test the full observed 20-position wire frame, even beyond the active layout.
        return Array.from({length:ZONES},(_,i)=>i===s.testIC-1 ? hsvCell([0,100,Math.min(s.max,50)]) : dark);
    }
    if (s.diagnostic === "RGB bands") {
        return Array.from({length:ZONES},(_,i)=>i<count ? hsvCell([Math.min(2,Math.floor(i*3/count))*120,100,Math.min(s.max,50)]) : dark);
    }
    const colors = [];
    if (s.forced) {
        const c = device.createColorArray(s.color,1,"Inline");
        const cell = hsvCell(rgbToHsv(c && c.length >= 3 ? [c[0],c[1],c[2]] : [0,0,0],s.max));
        return Array.from({length:ZONES},()=>cell);
    }
    for (let i=0;i<count;i++) {
        const c = device.color(0,s.flip ? count-1-i : i);
        colors.push(c && c.length >= 3 ? [c[0],c[1],c[2]] : [0,0,0]);
    }
    if (!s.multizone) {
        const avg = [0,1,2].map(ch=>Math.round(colors.reduce((sum,c)=>sum+c[ch],0)/count));
        const cell = hsvCell(rgbToHsv(avg,s.max));
        // Preserve the verified all-position uniform command.
        return Array.from({length:ZONES},()=>cell);
    }
    const cells = colors.map(c=>hsvCell(rgbToHsv(c,s.max)));
    while (cells.length<ZONES) cells.push(dark);
    return cells;
}
let layoutCount=0;
function applyLayout(count) {
    if(layoutCount===count)return;
    device.setSize([1,count]);
    device.setControllableLeds(Array.from({length:count},(_,i)=>"IC "+(i+1)),Array.from({length:count},(_,i)=>[0,i]));
    layoutCount=count;
    device.log("SHUNLEE active IC layout: "+count+" / 20 wire positions");
}

let socket = null, stopping = false, lastFrame = 0, lastKey = "", lastAttempt = 0;
function send(message) {
    if (!socket) return;
    socket.write(JSON.stringify(message), "127.0.0.1", RELAY_PORT);
}
function openRelay() {
    lastAttempt = Date.now();
    try {
        socket = udp.createSocket();
        socket.on("error", () => { device.log("SHUNLEE local UDP error"); });
        socket.bind(0);
        device.log("SHUNLEE local relay transport ready");
    } catch (e) { socket = null; device.log("SHUNLEE UDP initialization: "+e); }
}
export function Initialize() {
    stopping = false; lastFrame = 0; lastKey = "";
    device.setName(controller.name || "SHUNLEE RGBIC - Acoustic Panels");
    if (typeof device.setImageFromUrl === "function") device.setImageFromUrl(ICON_URL);
    layoutCount=0;
    applyLayout(config().count);
    openRelay();
}
export function Render() {
    if (stopping) return;
    const now = Date.now();
    if (!socket) { if (now-lastAttempt >= 4000) openRelay(); return; }
    const s = config();
    applyLayout(s.count);
    if (now-lastFrame < 1000/s.rate) return;
    const cells = canvasCells(s);
    const key = cells.map(c=>c.join(",")).join(";") + ":" + s.off;
    if (key === lastKey && now-lastFrame < KEEPALIVE_MS) return;
    try {
        send({v:1, ip:String(controller.ip), op:"frame", cells:cells, off:s.off});
        lastFrame = now; lastKey = key;
    } catch(e) { device.log("SHUNLEE relay write failed: "+e); }
}
export function Shutdown() {
    stopping = true;
    if (socket) {
        try {
            send({v:1,ip:String(controller.ip),op:"release",off:config().off});
            if (typeof device.pause === "function") device.pause(40);
        } catch(e) { device.log("SHUNLEE shutdown: "+e); }
        try { socket.close(); } catch (_) {}
        socket=null;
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
            const c = {id:ip, ip:ip, port:PORT, name:"SHUNLEE RGBIC - Acoustic Panels", zones:ZONES, image:ICON_URL, announced:true};
            service.addController(c);
            service.announceController(c);
            service.log("SHUNLEE controller registered: "+ip);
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
