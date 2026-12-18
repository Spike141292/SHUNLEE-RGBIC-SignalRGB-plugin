import tcp from "@SignalRGB/tcp";
import udp from "@SignalRGB/udp";

export function Name() { return "SHUNLEE RGBIC - Network Relay"; }
export function Version() { return "0.4.0"; }
export function Type() { return "network"; }
export function Publisher() { return "Spike141292"; }
export function Size() { return [1,1]; }
export function ImageUrl() { return ICON_URL; }
const ICON_URL = "https://raw.githubusercontent.com/Spike141292/SHUNLEE-RGBIC-SignalRGB-plugin/main/assets/icon.png";
const RELAY_PORT=46829, PORT=5577, ZONES=20, TIMEOUT=12000;
const POWER_ON=[0x71,0x23,0x0F,0xA3], POWER_OFF=[0x71,0x24,0x0F,0xA4];
function frame(cells, seq) {
    const payload=[0xE1,0x03,0,ZONES,0,0,ZONES];
    for(const c of cells) payload.push(...c);
    const out=[0xB0,0xB1,0xB2,0xB3,0,1,(seq>>8)&255,seq&255,(payload.length>>8)&255,payload.length&255,...payload];
    out.push(out.reduce((a,b)=>a+b,0)&255); return out;
}
function privateIP(ip) {
    if(typeof ip!=="string" || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))return false;
    const a=ip.split(".").map(Number);
    return a.every(n=>n>=0&&n<=255) && (a[0]===10 || a[0]===172&&a[1]>=16&&a[1]<=31 || a[0]===192&&a[1]===168);
}
function validCells(cells) {
    return Array.isArray(cells)&&cells.length===20&&cells.every(c=>Array.isArray(c)&&c.length===4&&c.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&c[0]===0xA1&&c[1]<=179&&(c[2]&127)<=100&&c[3]<=100);
}
let listener=null, clients={}, timer=null, dimmers={};
function dimmer(ip) {
    if(!dimmers[ip]) {
        let d={level:100,previous:100};
        try {
            const saved=JSON.parse(service.getSetting("brightness",ip)||"null");
            if(saved&&Number.isInteger(saved.level)&&saved.level>=0&&saved.level<=100&&Number.isInteger(saved.previous)&&saved.previous>=1&&saved.previous<=100)d=saved;
        }catch(_){}
        dimmers[ip]=d;
    }
    return dimmers[ip];
}
function scaled(cells,level) {
    return cells.map(c=>[c[0],c[1],c[2],Math.round(c[3]*level/100)]);
}
function brightnessControl(m,message) {
    if(!["brightness.get","brightness.adjust","brightness.toggle"].includes(m.op))return false;
    // Do not create or connect arbitrary controllers from dial requests.
    const c=clients[m.ip];
    if(!c||c.release)return true;
    const d=dimmer(m.ip), before=d.level;
    if(m.op==="brightness.adjust" && Number.isInteger(m.delta) && Math.abs(m.delta)<=100)
        d.level=Math.max(0,Math.min(100,d.level+m.delta));
    if(m.op==="brightness.toggle")d.level=d.level>0?0:d.previous;
    if(d.level>0)d.previous=d.level;
    if(d.level!==before){
        try{service.saveSetting("brightness",m.ip,JSON.stringify(d));}catch(e){log("brightness setting: "+e);}
        flush(c);
    }
    const p=Number(message.port);
    if(Number.isInteger(p)&&p>0&&p<=65535&&listener)
        try{listener.write(JSON.stringify({v:1,op:"brightness.state",ip:m.ip,level:d.level}),"127.0.0.1",p);}catch(e){log("brightness feedback: "+e);}
    return true;
}

function log(m){service.log("SHUNLEE relay: "+m);}
function closeClient(c) {
    const s=c.socket; c.socket=null;c.connected=false;c.connecting=false;c.power=null;
    if(s)try{s.close();}catch(_){}
}
function getClient(ip) {
    if(!clients[ip]){
        if(Object.keys(clients).length>=16)return null;
        clients[ip]={ip:ip,socket:null,connected:false,connecting:false,lastAttempt:-4000,lastSeen:Date.now(),lastRx:0,lastSend:0,seq:0x0238,power:null,cells:null,off:true,release:false};
    }
    return clients[ip];
}
function flush(c) {
    if(!c.connected||!c.socket)return;
    const now=Date.now();
    const cells=c.cells?scaled(c.cells,dimmer(c.ip).level):null;
    try {
        if(c.release&&c.off || cells&&cells.every(x=>x[3]===0)) {
            if(c.power!==false){c.socket.send(POWER_OFF);c.power=false;log("power off "+c.ip);}
            return;
        }
        if(c.release||!c.cells)return;
        if(c.power!==true){c.socket.send(POWER_ON);c.power=true;c.lastSend=now;log("power on "+c.ip);return;}
        if(now-c.lastSend<45)return;
        c.seq=(c.seq+1)&65535;c.socket.send(frame(cells,c.seq));c.lastSend=now;
    } catch(e){log("TCP send failed "+c.ip+": "+e);closeClient(c);}
}
function connect(c) {
    const now=Date.now();
    if(c.connected)return;
    if(c.connecting&&now-c.lastAttempt<4000)return;
    if(now-c.lastAttempt<4000)return;
    closeClient(c);c.lastAttempt=now;c.connecting=true;
    try{
        const s=tcp.createSocket();c.socket=s;
        s.on("connection",()=>{if(c.socket!==s)return;c.connected=true;c.connecting=false;c.power=null;log("connected "+c.ip+":"+PORT);flush(c);});
        s.on("close",()=>{if(c.socket===s){c.connected=false;c.connecting=false;c.power=null;}});
        s.on("error",e=>{if(c.socket===s){log("TCP error "+c.ip+": "+e);closeClient(c);}});
        s.connect(c.ip,PORT);
    }catch(e){log("connection failed "+c.ip+": "+e);closeClient(c);}
}
function receive(message) {
    // The SignalRGB UDP API supplies {address,data,port}. Only local process traffic is accepted.
    if(!message||!["127.0.0.1","::ffff:127.0.0.1","::1"].includes(String(message.address)))return;
    if(typeof message.data!=="string"||message.data.length>2048)return;
    let m;try{m=JSON.parse(message.data);}catch(_){return;}
    if(!m||m.v!==1||!privateIP(m.ip))return;
    if(brightnessControl(m,message))return;
    if(typeof m.off!=="boolean")return;
    if(m.op!=="release"&&!(m.op==="frame"&&validCells(m.cells)))return;
    if(m.op==="release"&&!clients[m.ip])return;
    const c=getClient(m.ip);if(!c)return;
    const now=Date.now();
    if(m.op==="frame"&&now-c.lastRx<35)return;
    c.lastRx=now;c.lastSeen=now;c.off=m.off;c.release=m.op==="release";
    c.cells=c.release?null:m.cells;
    if(c.release&&!c.off){closeClient(c);delete clients[c.ip];return;}
    if(c.connected)flush(c);else connect(c);
}
function tick() {
    const now=Date.now();
    for(const ip of Object.keys(clients)){
        const c=clients[ip];
        if(!c.release&&now-c.lastSeen>TIMEOUT){
            c.release=true;c.cells=null;
            if(!c.off){closeClient(c);delete clients[ip];continue;}
        }
        if(c.release){
            if(c.off&&c.power!==false){if(c.connected)flush(c);else connect(c);}
            if(c.power===false&&now-c.lastSeen>TIMEOUT+2000||now-c.lastSeen>60000){closeClient(c);delete clients[ip];}
        }
    }
}
function stop() {
    for(const ip of Object.keys(clients)){
        const c=clients[ip];if(c.off&&c.connected&&c.socket)try{c.socket.send(POWER_OFF);}catch(_){}
    }
    if(timer!==null&&typeof clearInterval==="function")clearInterval(timer);
    timer=null;
    if(listener)try{listener.close();}catch(_){}
    listener=null;
}
export function DiscoveryService(){
    this.IconUrl=ICON_URL;this.MDns=[];
    this.Initialize=function(){
        try{
            listener=udp.createSocket();
            listener.on("message",receive);
            listener.on("error",e=>log("UDP listener error: "+e));
            listener.bind(RELAY_PORT);
            log("listening on UDP "+RELAY_PORT+" (loopback only accepted)");
            if(typeof setInterval==="function")timer=setInterval(tick,1000);
        }catch(e){log("initialization error: "+e);}
    };
    this.Update=tick;
    this.Shutdown=stop;
    this.Discovered=function(){};
}
