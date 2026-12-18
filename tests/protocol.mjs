import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../network/SHUNLEERGBIC/SHUNLEERGBIC.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/m,'').replace(/\bexport function /g,'function ');
const context=vm.createContext({console});
vm.runInContext(source+'\nthis.test={frame,hsvCell,rgbToHsv};',context);
const {frame,hsvCell,rgbToHsv}=context.test;
const plain=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(plain(rgbToHsv([255,0,0])),[0,100,100]);
assert.deepEqual(plain(rgbToHsv([0,255,0])),[120,100,100]);
assert.deepEqual(plain(rgbToHsv([0,0,255])),[240,100,100]);
assert.deepEqual(plain(rgbToHsv([0,0,0])),[0,0,0]);
assert.deepEqual(plain(rgbToHsv([255,0,0],25)),[0,100,25]);
assert.deepEqual(plain(hsvCell([359,100,100])),[0xA1,179,228,100]);
const red=frame(Array.from({length:20},()=>hsvCell([0,100,100])),0x0239);
const expected='b0b1b2b3000102390057e1030014000014'+'a1006464'.repeat(20)+'99';
assert.equal(Buffer.from(red).toString('hex'),expected);
assert.equal(red.length,98);
const mixed=frame(Array.from({length:20},(_,i)=>hsvCell([i*18,100,50])),0xFFFF);
assert.equal(mixed.length,98);
assert.equal(mixed.at(-1),mixed.slice(0,-1).reduce((a,b)=>a+b,0)&255);
console.log('Protocol tests passed (capture replay, RGB/HSV, checksum, zones).');


// Mock the actual device UDP -> discovery TCP chain.
const incoming=[];const txEvents={};const tcpWrites=[];let now=10000;
const txSocket={bind(){},on(n,cb){txEvents[n]=cb;},write(data,ip,port){assert.equal(ip,'127.0.0.1');assert.equal(port,46829);incoming.push(data);},close(){}};
context.udp={createSocket:()=>txSocket};context.controller={ip:'192.168.1.10',name:'Test'};
let rgb=[255,0,0];context.device={log(){},setName(){},setSize(){},setControllableLeds(){},color(){return rgb;}};
context.Date={now:()=>now};
const relaySource=fs.readFileSync(new URL('../network/SHUNLEERelay/SHUNLEERelay.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/\bexport function /g,'function ');
const callbacks={};const listener={on(n,cb){callbacks[n]=cb;},bind(port){assert.equal(port,46829);},close(){}};
const socketCallbacks={};const tcpSocket={on(n,cb){socketCallbacks[n]=cb;},connect(ip,port){assert.equal(ip,'192.168.1.10');assert.equal(port,5577);socketCallbacks.connection();},send(bytes){tcpWrites.push(plain(bytes));},close(){}};
const rc=vm.createContext({console,Date:{now:()=>now},udp:{createSocket:()=>listener},tcp:{createSocket:()=>tcpSocket},service:{log(){}}});
vm.runInContext(relaySource+'\nthis.d=new DiscoveryService();d.Initialize();',rc);
function drain(){while(incoming.length)callbacks.message({address:'127.0.0.1',data:incoming.shift()});}
vm.runInContext('Initialize();Render();',context);drain();
assert.deepEqual(tcpWrites[0],[0x71,0x23,0x0F,0xA3]);
now+=1100;vm.runInContext('Render();',context);drain();assert.equal(tcpWrites[1].length,98);
const before=tcpWrites.length;callbacks.message({address:'192.168.1.20',data:JSON.stringify({v:1,ip:'192.168.1.10',op:'release',off:true})});assert.equal(tcpWrites.length,before);
vm.runInContext('Shutdown();',context);drain();assert.deepEqual(tcpWrites.at(-1),[0x71,0x24,0x0F,0xA4]);
console.log('Mock UDP/TCP transport and default shutdown passed.');

// Captured 14-IC configuration: active cells followed by six dark wire positions.
context.ZoneMode="Per IC (configured)";context.ActiveICCount=14;
context.device.color=(x,y)=>y<7?[255,0,0]:[0,255,0];
let cells=plain(vm.runInContext('canvasCells(config())',context));
assert.equal(cells.length,20);assert.deepEqual(cells[0],[161,0,100,100]);assert.deepEqual(cells[7],[161,60,100,100]);assert.equal(cells.slice(14).every(c=>c[3]===0),true);
context.DiagnosticMode="Single IC";context.TestIC=19;
cells=plain(vm.runInContext('canvasCells(config())',context));assert.deepEqual(cells.map((c,i)=>c[3]?i+1:0).filter(Boolean),[19]);assert.equal(cells[18][3],50);
context.DiagnosticMode="RGB bands";cells=plain(vm.runInContext('canvasCells(config())',context));assert.equal(cells.slice(0,14).every(c=>c[3]===50),true);assert.equal(cells.slice(14).every(c=>c[3]===0),true);assert.equal(new Set(cells.slice(0,14).map(c=>c[1])).size,3);
context.DiagnosticMode="Off";context.ZoneMode="Uniform";cells=plain(vm.runInContext('canvasCells(config())',context));assert.equal(new Set(cells.map(c=>c.join(','))).size,1);assert.equal(cells.length,20);
console.log('Configured IC mapping, 20-position test, RGB bands and uniform compatibility passed.');

// Temporal interpolation: cyan to magenta, midpoint blue mix, convergence, retarget.
context.ColorTransition="250 ms";context.ZoneMode="Per IC (configured)";context.DiagnosticMode="Off";context.ActiveICCount=14;
vm.runInContext('resetFade()',context);
let hue=[0,255,255];context.device.color=()=>hue;
let first=plain(vm.runInContext('canvasCells(config(),1000)',context));assert.deepEqual(first[0],[161,90,100,100]);
hue=[255,0,255];let edge=plain(vm.runInContext('canvasCells(config(),1050)',context));assert.deepEqual(edge[0],first[0]);
let mid=plain(vm.runInContext('canvasCells(config(),1175)',context));assert.deepEqual(mid[0],[161,120,50,100]);
let end=plain(vm.runInContext('canvasCells(config(),1300)',context));assert.deepEqual(end[0],[161,150,100,100]);
hue=[255,0,0];vm.runInContext('canvasCells(config(),1350)',context);
hue=[0,255,0];let retarget=plain(vm.runInContext('canvasCells(config(),1400)',context));assert.notDeepEqual(retarget[0],end[0]);assert.notDeepEqual(retarget[0],[161,60,100,100]);
hue=[0,0,0];let blackout=plain(vm.runInContext('canvasCells(config(),1450)',context));assert.equal(blackout.every(c=>c[3]===0),true);
context.DiagnosticMode="Single IC";context.TestIC=19;let direct=plain(vm.runInContext('canvasCells(config(),1500)',context));assert.deepEqual(direct.map((c,i)=>c[3]?i+1:0).filter(Boolean),[19]);
console.log('Fade interpolation, retargeting, immediate blackout and diagnostic bypass passed.');
