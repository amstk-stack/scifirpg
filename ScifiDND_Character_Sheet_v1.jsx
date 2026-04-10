import React, { useState, useMemo, useCallback, useEffect, memo, useRef } from "react";

// ═══════════════════════════════════════════
// STORAGE (With localStorage Fallback)
// ═══════════════════════════════════════════

const store = {
  async get(k) { 
    try { 
      if (window.storage && window.storage.get) {
        const r = await window.storage.get(k); 
        return r ? JSON.parse(r.value) : null; 
      }
      const r = window.localStorage.getItem(k);
      return r ? JSON.parse(r) : null;
    } catch { return null; } 
  },
  async set(k, v) { 
    try { 
      if (window.storage && window.storage.set) {
        await window.storage.set(k, JSON.stringify(v)); 
        return;
      }
      window.localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { console.error("Storage set error:", e); } 
  },
  async del(k) { 
    try { 
      if (window.storage && window.storage.delete) {
        await window.storage.delete(k); 
        return;
      }
      window.localStorage.removeItem(k);
    } catch {} 
  },
};

// ═══════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════

const ATTR_NAMES = ["STR","DEX","CON","INT","WIS","CHA"];
const CURRENCIES = ["$e","v€","人¥"];
const LOOKUP_TABLE = [[0,-14],[1,-9],[3,-5],[5,-3],[7,-1],[9,0],[10,0],[12,2],[14,2],[16,4],[18,4],[20,5]];
const LEVEL_THRESHOLDS = [5,10,15,25,40,65];
const WEAPON_TYPES = ["","Knife","Sword","Slug","DEW"];
const ITEM_TYPES = ["Weapon","Suit","Clothing","Key Items","Medical","Engineering Materials","Scrap","Modification","Misc."];
const MOD_APPLIES_TO = ["Any","Weapon","Suit"];
const TYPE_COLORS = {Weapon:"#f55",Suit:"#6cf",Clothing:"#c8a0ff","Key Items":"#e8b830",Medical:"#5f8","Engineering Materials":"#fa0",Scrap:"#888",Modification:"#ff0","Misc.":"#aaa"};
const SUIT_CLASSES = ["Light","Medium","Heavy","Stealth"];
const COMBAT_MAP = {Knife:"Knives",Sword:"LongBlades",Slug:"Slug Throwers",DEW:"DEWs"};

const GENERAL_SKILLS = [
  {name:"Zero-G Movement",mod:"D/S/I/W",type:"multi",weights:{DEX:1.25,STR:1,INT:1.25,WIS:1.25},divisor:1.2},
  {name:"Pilot",mod:"Dex",type:"single",attr:"DEX"},{name:"Stealth",mod:"Dex",type:"single",attr:"DEX"},
  {name:"Shoot",mod:"Dex",type:"single",attr:"DEX"},{name:"Stab",mod:"Dex/Str",type:"dual",primary:"DEX",secondary:"STR"},
  {name:"Punch",mod:"Str/Dex",type:"dual",primary:"STR",secondary:"DEX"},{name:"Persuade",mod:"Cha",type:"single",attr:"CHA"},
  {name:"Performance",mod:"Cha",type:"single",attr:"CHA"},{name:"Intimidation",mod:"Cha",type:"single",attr:"CHA"},
  {name:"Language",mod:"Cha/Int",type:"dual",primary:"CHA",secondary:"INT"},{name:"Engineering",mod:"Wis",type:"single",attr:"WIS"},
  {name:"Perception",mod:"Wis",type:"single",attr:"WIS"},{name:"Survival",mod:"Wis",type:"single",attr:"WIS"},
  {name:"Insight",mod:"Wis/Int",type:"dual",primary:"WIS",secondary:"INT"},{name:"Medicine",mod:"Int",type:"single",attr:"INT"},
  {name:"Science",mod:"Int",type:"single",attr:"INT"},{name:"Program",mod:"Int",type:"single",attr:"INT"},
  {name:"Alert",mod:"Dex/Wis",type:"dual",primary:"DEX",secondary:"WIS"},{name:"Steady",mod:"Wis/Dex",type:"dual",primary:"WIS",secondary:"DEX"},
];

const BASE_SPECIALIZED = {
  Pilot:["Atmospheric Flight","Fighter","Smallcraft","Corvette","Frigate","Cruiser","Capital"],
  Engineer:["Salvage","Fabrication","Chemical","Mechanical","Civil","Subspacial","Nuclear"],
  Programming:["Modern","Cyberwarfare","Cyber Security","Software Engineer","Network Architecture"],
  Combat:["Fists","Knives","LongBlades","Slug Throwers","DEWs"],
  Language:["English","Spanish","French","Chinese","Japanese"],
  Medicine:["Infectious Disease","Trauma Care","Genetics","Cybernetics"],
  "Knowledge — Science":["Biology","Chemistry","Physics","Astronomy"],
  "Knowledge — Combat":["Tactics","Strategy"],
  "Knowledge — Politics":["Underworld","Earth","Inner Colonies","Diaspora","Megacorps","Religion"],
};
const BASE_SPEC_TO_GENERAL = {Pilot:"Pilot",Engineer:"Engineering",Programming:"Program",Combat:null,Language:"Language",Medicine:"Medicine","Knowledge — Science":"Science","Knowledge — Combat":null,"Knowledge — Politics":null};

const TABS = [{id:"skills",label:"Skills"},{id:"inventory",label:"Inventory"}];

// ═══════════════════════════════════════════
// PURE FUNCTIONS
// ═══════════════════════════════════════════

function lookup(v){let r=-14;for(const[t,m]of LOOKUP_TABLE){if(v>=t)r=m;else break;}return r;}
function getLevel(p){if(!p||p<5)return null;let l=0;for(let i=0;i<LEVEL_THRESHOLDS.length;i++){if(p>=LEVEL_THRESHOLDS[i])l=i;else break;}return l;}
function nextLevelCost(p){const c=p||0;for(const t of LEVEL_THRESHOLDS){if(c<t)return t-c;}return null;}
function xpCost(s){if(s===10)return 0;if(s<10)return Math.ceil(Math.pow(Math.abs(10-s),1.35));return Math.floor(Math.pow(s-10,1.15)*-1);}
function getSkillConst(sk,mods){if(sk.type==="single")return mods[sk.attr];if(sk.type==="dual")return Math.ceil((1.25*mods[sk.primary]+mods[sk.secondary])/2);const wS=Object.entries(sk.weights).reduce((a,[k,w])=>a+w*mods[k],0);return Math.ceil(wS/sk.divisor);}
function calcSkillBonus(sk,pts,mods){if(sk.type==="single"&&pts===0)return Math.ceil(mods[sk.attr]/2);return Math.floor((Math.floor(pts/5)+getSkillConst(sk,mods))/2);}
function calcNextCost(sk,pts,mods){const C=getSkillConst(sk,mods);if(sk.type==="single"&&pts===0)return(C&1)===0?10:15;const Q=Math.floor(pts/5),toN=5-(pts%5);return((Q+C)&1)?toN:toN+5;}

let _nid=Date.now();const nid=()=>_nid++;
const blankItem=()=>({name:"",type:"Weapon",quantity:1,notes:"",itemValue:0,itemCurrency:"$e",weaponType:"",weaponDmgBase:0,weaponMods:"",suitClass:"",suitSoak:0,suitAssist:0,suitHinder:0,removable:true,appliesTo:"Any",modDmgBonus:0,modEffectNotes:"",modSoakBonus:0,modAssistBonus:0,modHinderReduction:0,attachedMods:[]});

const defaultCharData=()=>({
  attrs:{STR:10,DEX:10,CON:10,INT:10,WIS:10,CHA:10},
  skillPoints:Object.fromEntries(GENERAL_SKILLS.map(s=>[s.name,0])),
  suitPoints:{Light:0,Medium:0,Heavy:0,Stealth:0},
  specPoints:{},currencies:{"$e":0,"v€":0,"人¥":0},
  injuries:"",bio:"",newXP:0,initialXP:0,charName:"",
  inventory:[],equippedWeaponId:null,equippedSuitId:null,
});

// ═══════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════

const S={
  root:{minHeight:"100vh",background:"linear-gradient(170deg,#040d08 0%,#061210 40%,#0a0a14 100%)",color:"#c8d8d0",fontFamily:"'Share Tech Mono',monospace",position:"relative"},
  scanline:{position:"fixed",top:0,left:0,right:0,bottom:0,pointerEvents:"none",zIndex:100,background:"repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,255,170,0.01) 2px,rgba(0,255,170,0.01) 4px)"},
  label:{fontSize:"11px",color:"rgba(0,255,170,0.5)",letterSpacing:"2px"},
  labelSm:{fontSize:"9px",color:"rgba(0,255,170,0.5)",letterSpacing:"2px",textAlign:"center"},
  attrLabel:{fontWeight:"bold",color:"#0fa",letterSpacing:"2px",marginBottom:"4px",fontFamily:"'Orbitron',sans-serif"},
  skillName:{color:"#c8d8d0"},skillMod:{color:"rgba(0,255,170,0.4)"},
  divider:{borderBottom:"1px solid rgba(0,255,170,0.05)"},
  warn:{fontSize:"10px",color:"rgba(255,200,60,0.5)",fontStyle:"italic"},
  specBox:{background:"rgba(0,255,170,0.03)",borderRadius:"6px",border:"1px solid rgba(0,255,170,0.06)"},
  specHeader:{fontFamily:"'Orbitron',sans-serif",fontSize:"11px",color:"#0fa",letterSpacing:"2px",margin:0,textTransform:"uppercase"},
  specColHead:{fontSize:"7px",color:"rgba(0,255,170,0.3)"},
  specSkill:{color:"#a8b8b0",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"},
  modTag:{fontSize:"10px",color:"#ff0",marginBottom:"2px"},
  footer:{textAlign:"center",fontSize:"9px",color:"rgba(0,255,170,0.2)",letterSpacing:"3px",padding:"8px 0"},
};

// ═══════════════════════════════════════════
// PRIMITIVES
// ═══════════════════════════════════════════

function NI({value,onChange,min=0,max=99,width="48px",disabled=false,style}){
  return <input type="number" value={value??""} disabled={disabled} onChange={e=>{const v=e.target.value===""?0:parseInt(e.target.value);if(!isNaN(v)&&v>=min&&v<=max)onChange(v);}}
    style={{width,background:disabled?"rgba(0,255,170,0.02)":"rgba(0,255,170,0.06)",border:"1px solid rgba(0,255,170,0.2)",color:disabled?"rgba(0,255,170,0.4)":"#0fa",fontFamily:"'Share Tech Mono',monospace",fontSize:"14px",padding:"4px 6px",borderRadius:"3px",textAlign:"center",outline:"none",...style}} />;
}
function TI({value,onChange,placeholder="",width="120px",disabled=false,style}){
  return <input type="text" value={value??""} disabled={disabled} onChange={e=>onChange?.(e.target.value)} placeholder={placeholder}
    style={{width,background:disabled?"rgba(0,255,170,0.02)":"rgba(0,255,170,0.06)",border:"1px solid rgba(0,255,170,0.2)",color:disabled?"rgba(0,255,170,0.4)":"#e0e0e0",fontFamily:"'Share Tech Mono',monospace",fontSize:"13px",padding:"4px 8px",borderRadius:"3px",outline:"none",...style}} />;
}
function TA({value,onChange,placeholder="",rows=4,disabled=false,style}){
  return <textarea value={value??""} disabled={disabled} onChange={e=>onChange?.(e.target.value)} placeholder={placeholder} rows={rows}
    style={{width:"100%",background:disabled?"rgba(0,255,170,0.02)":"rgba(0,255,170,0.06)",border:"1px solid rgba(0,255,170,0.2)",color:disabled?"rgba(0,255,170,0.4)":"#e0e0e0",fontFamily:"'Share Tech Mono',monospace",fontSize:"13px",padding:"8px",borderRadius:"3px",outline:"none",resize:"vertical",boxSizing:"border-box",...style}} />;
}
function SI({value,onChange,options,width="100px",disabled=false,style}){
  return <select value={value} disabled={disabled} onChange={e=>onChange?.(e.target.value)} style={{width,background:"rgba(0,20,10,0.9)",border:"1px solid rgba(0,255,170,0.2)",color:disabled?"rgba(0,255,170,0.4)":"#0fa",fontFamily:"'Share Tech Mono',monospace",fontSize:"13px",padding:"4px 6px",borderRadius:"3px",outline:"none",cursor:disabled?"default":"pointer",...style}}>
    {options.map(o=><option key={o} value={o}>{o||"—"}</option>)}</select>;
}
function Badge({val,color="#0fa"}){return <span style={{display:"inline-block",minWidth:"32px",textAlign:"center",background:`${color}18`,border:`1px solid ${color}44`,borderRadius:"4px",padding:"2px 8px",fontSize:"14px",fontFamily:"'Share Tech Mono',monospace",color}}>{val}</span>;}
function CostBadge({val}){if(val===null)return <span style={{fontSize:"10px",color:"rgba(0,255,170,0.15)"}}>MAX</span>;return <span style={{fontSize:"11px",color:"rgba(255,200,60,0.5)",fontFamily:"'Share Tech Mono',monospace"}}>{val}</span>;}
function Collapsible({title,children,defaultOpen=true,accent="#0fa",style}){
  const[open,setOpen]=useState(defaultOpen);
  return <div style={{background:"rgba(0,255,170,0.02)",border:"1px solid rgba(0,255,170,0.12)",borderRadius:"8px",marginBottom:"12px",overflow:"hidden",...style}}>
    <button onClick={()=>setOpen(!open)} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 14px",background:"none",border:"none",cursor:"pointer",borderBottom:open?"1px solid rgba(0,255,170,0.1)":"none"}}>
      <h2 style={{margin:0,fontSize:"13px",fontFamily:"'Orbitron',sans-serif",color:accent,letterSpacing:"2px",textTransform:"uppercase"}}>{title}</h2>
      <span style={{fontSize:"14px",color:accent,transition:"transform 0.2s",transform:open?"rotate(0deg)":"rotate(-90deg)",fontFamily:"monospace"}}>▼</span>
    </button>{open&&<div style={{padding:"12px 14px"}}>{children}</div>}</div>;
}
function Btn({children,onClick,color="#0fa",disabled=false,style}){
  return <button onClick={onClick} disabled={disabled} style={{background:disabled?"rgba(0,255,170,0.03)":`${color}15`,border:`1px solid ${disabled?"#333":color+"55"}`,color:disabled?"#555":color,borderRadius:"4px",padding:"6px 14px",cursor:disabled?"default":"pointer",fontFamily:"'Orbitron',sans-serif",fontSize:"10px",letterSpacing:"2px",textTransform:"uppercase",...style}}>{children}</button>;
}
function ItemFields({item,setItem,mob}){
  const lw=mob?"70px":"100px",g=mob?"5px 6px":"8px 12px";
  return <div style={{display:"grid",gridTemplateColumns:`${lw} 1fr`,gap:g,alignItems:"center",fontSize:mob?"12px":"13px"}}>
    <span style={{color:"rgba(0,255,170,0.5)"}}>Name:</span><TI value={item.name} onChange={v=>setItem(p=>({...p,name:v}))} width="100%" />
    <span style={{color:"rgba(0,255,170,0.5)"}}>Type:</span><SI value={item.type} onChange={v=>setItem(p=>({...p,type:v}))} options={ITEM_TYPES} width={mob?"140px":"200px"} />
    <span style={{color:"rgba(0,255,170,0.5)"}}>Qty:</span><NI value={item.quantity} onChange={v=>setItem(p=>({...p,quantity:v}))} min={1} max={9999} width="60px" />
    <span style={{color:"rgba(0,255,170,0.5)"}}>Value:</span><div style={{display:"flex",gap:"6px",alignItems:"center"}}><NI value={item.itemValue} onChange={v=>setItem(p=>({...p,itemValue:v}))} min={0} max={999999} width="70px" /><SI value={item.itemCurrency} onChange={v=>setItem(p=>({...p,itemCurrency:v}))} options={CURRENCIES} width="65px" /></div>
    <span style={{color:"rgba(0,255,170,0.5)"}}>Notes:</span><TI value={item.notes} onChange={v=>setItem(p=>({...p,notes:v}))} width="100%" />
    {item.type==="Weapon"&&<><span style={{color:"rgba(255,120,120,0.6)"}}>Wpn Type:</span><SI value={item.weaponType} onChange={v=>setItem(p=>({...p,weaponType:v}))} options={WEAPON_TYPES} width="120px" /><span style={{color:"rgba(255,120,120,0.6)"}}>Base Dmg:</span><NI value={item.weaponDmgBase} onChange={v=>setItem(p=>({...p,weaponDmgBase:v}))} width="60px" /><span style={{color:"rgba(255,120,120,0.6)"}}>Mods:</span><TI value={item.weaponMods} onChange={v=>setItem(p=>({...p,weaponMods:v}))} width="100%" /></>}
    {item.type==="Suit"&&<><span style={{color:"rgba(100,200,255,0.6)"}}>Class:</span><SI value={item.suitClass} onChange={v=>setItem(p=>({...p,suitClass:v}))} options={["", ...SUIT_CLASSES]} width="120px" /><span style={{color:"rgba(100,200,255,0.6)"}}>Soak:</span><NI value={item.suitSoak} onChange={v=>setItem(p=>({...p,suitSoak:v}))} min={-10} max={20} width="60px" /><span style={{color:"rgba(100,200,255,0.6)"}}>Assist:</span><NI value={item.suitAssist} onChange={v=>setItem(p=>({...p,suitAssist:v}))} min={-10} max={20} width="60px" /><span style={{color:"rgba(100,200,255,0.6)"}}>Hinder:</span><NI value={item.suitHinder} onChange={v=>setItem(p=>({...p,suitHinder:v}))} min={0} max={20} width="60px" /></>}
    {item.type==="Modification"&&<><span style={{color:"rgba(255,255,0,0.6)"}}>Applies To:</span><SI value={item.appliesTo} onChange={v=>setItem(p=>({...p,appliesTo:v}))} options={MOD_APPLIES_TO} width="120px" /><span style={{color:"rgba(255,255,0,0.6)"}}>Removable:</span><label style={{display:"flex",alignItems:"center",gap:"6px",cursor:"pointer",color:"#ff0",fontSize:"12px"}}><input type="checkbox" checked={item.removable} onChange={e=>setItem(p=>({...p,removable:e.target.checked}))} style={{accentColor:"#ff0"}} />{item.removable?"Yes":"No — permanent"}</label>
    {(item.appliesTo==="Weapon"||item.appliesTo==="Any")&&<><span style={{color:"rgba(255,120,120,0.5)"}}>Dmg +:</span><NI value={item.modDmgBonus} onChange={v=>setItem(p=>({...p,modDmgBonus:v}))} min={-10} max={50} width="60px" /></>}
    {(item.appliesTo==="Suit"||item.appliesTo==="Any")&&<><span style={{color:"rgba(100,200,255,0.5)"}}>Soak +:</span><NI value={item.modSoakBonus} onChange={v=>setItem(p=>({...p,modSoakBonus:v}))} min={-10} max={20} width="60px" /><span style={{color:"rgba(100,200,255,0.5)"}}>Assist +:</span><NI value={item.modAssistBonus} onChange={v=>setItem(p=>({...p,modAssistBonus:v}))} min={-10} max={20} width="60px" /><span style={{color:"rgba(100,200,255,0.5)"}}>Hinder −:</span><NI value={item.modHinderReduction} onChange={v=>setItem(p=>({...p,modHinderReduction:v}))} min={-10} max={20} width="60px" /></>}
    <span style={{color:"rgba(255,255,0,0.5)"}}>Effect:</span><TI value={item.modEffectNotes} onChange={v=>setItem(p=>({...p,modEffectNotes:v}))} width="100%" /></>}
  </div>;
}

// ═══════════════════════════════════════════
// MEMOIZED SUB-COMPONENTS
// ═══════════════════════════════════════════

const MemoGeneralSkills=memo(function MemoGeneralSkills({skillData,skillPoints,set,RO,mob}){
  const rg=mob?"3fr 60px 55px 42px":"2fr 1fr 70px 70px 50px";
  return <Collapsible title="General Skills">
    {!mob&&<div style={{display:"grid",gridTemplateColumns:rg,gap:"4px",alignItems:"center",marginBottom:"8px",padding:"0 4px"}}><span style={S.label}>SKILL</span><span style={S.label}>MODIFIER</span><span style={S.labelSm}>PTS</span><span style={S.labelSm}>BONUS</span><span style={S.labelSm}>NEXT</span></div>}
    {mob&&<div style={{display:"grid",gridTemplateColumns:rg,gap:"3px",marginBottom:"6px",padding:"0 2px",alignItems:"center"}}><span style={{...S.label,fontSize:"9px"}}>SKILL</span><span style={{...S.label,fontSize:"9px",textAlign:"center"}}>PTS</span><span style={{...S.label,fontSize:"9px",textAlign:"center"}}>BNS</span><span style={{...S.label,fontSize:"9px",textAlign:"center"}}>NXT</span></div>}
    {skillData.map(({sk,pts,bonus,nc})=>mob?
      <div key={sk.name} style={{display:"grid",gridTemplateColumns:rg,gap:"3px",alignItems:"center",padding:"4px 2px",...S.divider}}><div><div style={{fontSize:"12px",...S.skillName}}>{sk.name}</div><div style={{fontSize:"9px",...S.skillMod}}>{sk.mod}</div></div><NI value={pts} onChange={v=>set("skillPoints",{...skillPoints,[sk.name]:v})} disabled={RO} max={999} width="50px" style={{fontSize:"13px"}} /><div style={{textAlign:"center"}}><Badge val={bonus>=0?`+${bonus}`:bonus} color={bonus>0?"#0fa":bonus<0?"#f55":"#888"} /></div><div style={{textAlign:"center"}}><CostBadge val={nc} /></div></div>
    :
      <div key={sk.name} style={{display:"grid",gridTemplateColumns:rg,gap:"4px",alignItems:"center",padding:"5px 4px",...S.divider}}><span style={{fontSize:"13px",...S.skillName}}>{sk.name}</span><span style={{fontSize:"12px",...S.skillMod}}>{sk.mod}</span><NI value={pts} onChange={v=>set("skillPoints",{...skillPoints,[sk.name]:v})} disabled={RO} max={999} width="64px" /><div style={{textAlign:"center"}}><Badge val={bonus>=0?`+${bonus}`:bonus} color={bonus>0?"#0fa":bonus<0?"#f55":"#888"} /></div><div style={{textAlign:"center"}}><CostBadge val={nc} /></div></div>
    )}
  </Collapsible>;
});

const MemoSuitClasses=memo(function MemoSuitClasses({suitPoints,suitLevels,stealthB,set,RO,mob}){
  const rg=mob?"2fr 60px 55px 42px":"2fr 1fr 70px 70px 50px";
  return <Collapsible title="Suit Classes">
    <div style={{display:"grid",gridTemplateColumns:rg,gap:mob?"3px":"4px",alignItems:"center",marginBottom:"8px",padding:"0 4px"}}><span style={{...S.label,fontSize:mob?"9px":"11px"}}>CLASS</span><span style={{...S.label,fontSize:mob?"9px":"11px",textAlign:mob?"center":undefined}}>PTS</span><span style={{...S.label,fontSize:mob?"9px":"11px",textAlign:"center"}}>{mob?"LVL":"LEVEL"}</span><span style={{...S.label,fontSize:"9px",textAlign:"center"}}>NXT</span>{!mob&&<span style={{...S.label,fontSize:"9px",textAlign:"center"}}>BNS</span>}</div>
    {SUIT_CLASSES.map(sc=>{const lvl=suitLevels[sc],bonus=sc==="Stealth"?stealthB:lvl,nc=nextLevelCost(suitPoints[sc]);
      return <div key={sc} style={{display:"grid",gridTemplateColumns:rg,gap:mob?"3px":"4px",alignItems:"center",padding:"5px 4px",...S.divider}}><span style={{fontSize:mob?"12px":"13px",...S.skillName}}>{sc}</span><NI value={suitPoints[sc]} onChange={v=>set("suitPoints",{...suitPoints,[sc]:v})} disabled={RO} width={mob?"50px":"56px"} /><span style={{fontSize:"12px",...S.skillMod,textAlign:"center"}}>{lvl!==null?`Lv.${lvl}`:"—"}</span><div style={{textAlign:"center"}}><CostBadge val={nc} /></div>{!mob&&<div style={{textAlign:"center"}}><Badge val={bonus!==null?bonus:"—"} color={bonus>0?"#0fa":"#888"} /></div>}</div>;})}
    <div style={S.warn}>⚠ Level 0 (5 pts) to equip — 5/10/15/25/40/65</div>
  </Collapsible>;
});

const MemoSpecialized=memo(function MemoSpecialized({SPECIALIZED_FULL,SPEC_TO_GENERAL_FULL,skillPoints,specDerived,specPoints,set,RO,mob}){
  return <Collapsible title="Specialized Skills" defaultOpen={false}>
    <div style={{fontSize:"10px",color:"rgba(0,255,170,0.4)",marginBottom:"10px"}}>1 general skill pt = 0.25 derived pts (rounded down)</div>
    <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr",gap:mob?"10px":"16px"}}>
      {Object.entries(SPECIALIZED_FULL).map(([cat,subs])=>{const gn=SPEC_TO_GENERAL_FULL[cat],gp=gn?(skillPoints[gn]||0):0;const sg=mob?"2fr 30px 42px 36px 28px 28px":"2fr 38px 46px 46px 36px 36px";
        return <div key={cat} style={{...S.specBox,padding:mob?"8px":"12px"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"6px"}}><h4 style={S.specHeader}>{cat}</h4>{gn&&<span style={{fontSize:"9px",color:"rgba(0,255,170,0.35)"}}>← {gn} ({gp})</span>}</div>
          <div style={{display:"grid",gridTemplateColumns:sg,gap:"2px",alignItems:"center",padding:"0 0 3px 0",borderBottom:"1px solid rgba(0,255,170,0.08)",marginBottom:"3px"}}>{["","DRV","MAN","TOT","BNS","NXT"].map(h=><span key={h} style={S.specColHead}>{h}</span>)}</div>
          {subs.map(sub=>{const k=`${cat}:${sub}`,dv=specDerived[k]||0,mn=specPoints[k]||0,tot=dv+mn,lvl=getLevel(tot),nc=nextLevelCost(tot);
            return <div key={k} style={{display:"grid",gridTemplateColumns:sg,gap:"2px",alignItems:"center",padding:"2px 0",...S.divider}}><span style={{fontSize:mob?"10px":"11px",...S.specSkill}}>{sub}</span><span style={{fontSize:"10px",color:dv>0?"#6cf":"rgba(0,255,170,0.2)",textAlign:"center"}}>{dv>0?dv:"—"}</span><NI value={mn} onChange={v=>set("specPoints",{...specPoints,[k]:v})} disabled={RO} width={mob?"34px":"38px"} style={{fontSize:"12px"}} /><span style={{fontSize:"11px",textAlign:"center",fontWeight:"bold",color:tot>0?"#0fa":"rgba(0,255,170,0.2)"}}>{tot>0?tot:"—"}</span><span style={{fontSize:"11px",textAlign:"center",color:lvl!==null?"#e8b830":"rgba(0,255,170,0.2)",fontWeight:"bold"}}>{lvl!==null?lvl:"—"}</span><div style={{textAlign:"center"}}><CostBadge val={nc} /></div></div>;})}
        </div>;})}
    </div>
  </Collapsible>;
});

const MemoEquipDisplay=memo(function MemoEquipDisplay({ew,es,wDmgMod,wModDmg,soakMod,assistMod,hinderMod,aaAttr,ahAttr,mob}){
  return <Collapsible title="Equipped Loadout" accent="#e8b830"><div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr",gap:mob?"12px":"20px"}}>
    <div style={{background:"rgba(255,80,80,0.04)",borderRadius:"6px",padding:mob?"10px":"14px",border:"1px solid rgba(255,80,80,0.1)"}}><h4 style={{fontFamily:"'Orbitron',sans-serif",fontSize:"12px",color:"#f55",letterSpacing:"2px",margin:"0 0 8px 0"}}>WEAPON</h4>
      {ew?<div style={{fontSize:"13px"}}>{[["Name",ew.name,"#e0e0e0"],["Type",ew.weaponType||"—","#f88"],["Base",ew.weaponDmgBase,"#f88"],["Mod+",`+${wModDmg}`,"#ff0"],["Skill+",`+${wDmgMod}`,"#f88"]].map(([l,v,c])=><div key={l} style={{display:"flex",justifyContent:"space-between",marginBottom:"4px"}}><span style={{color:"rgba(255,120,120,0.5)"}}>{l}</span><span style={{color:c}}>{v}</span></div>)}<div style={{display:"flex",justifyContent:"space-between",borderTop:"1px solid rgba(255,80,80,0.15)",paddingTop:"4px"}}><span style={{color:"rgba(255,120,120,0.5)"}}>Total</span><span style={{color:"#f55",fontSize:"16px",fontWeight:"bold"}}>{ew.weaponDmgBase+wDmgMod+wModDmg}</span></div>
        {ew.attachedMods.length>0&&<div style={{marginTop:"6px",borderTop:"1px solid rgba(255,80,80,0.1)",paddingTop:"4px"}}>{ew.attachedMods.map(m=><div key={m.id} style={S.modTag}>⬥ {m.name}{m.modDmgBonus?` (+${m.modDmgBonus}dmg)`:""}{m.modEffectNotes?` — ${m.modEffectNotes}`:""}</div>)}</div>}
      </div>:<div style={{color:"rgba(255,120,120,0.3)",fontSize:"11px",fontStyle:"italic"}}>No weapon equipped</div>}
    </div>
    <div style={{background:"rgba(0,255,170,0.04)",borderRadius:"6px",padding:mob?"10px":"14px",border:"1px solid rgba(0,255,170,0.1)"}}><h4 style={{fontFamily:"'Orbitron',sans-serif",fontSize:"12px",color:"#0fa",letterSpacing:"2px",margin:"0 0 8px 0"}}>SUIT</h4>
      {es?<div style={{fontSize:"13px"}}>{[["Name",es.name,"#e0e0e0"],["Class",es.suitClass,"#0fa"],["S/A/H",`${soakMod}/${assistMod}/${hinderMod}`,"#0fa"],["Assists",aaAttr||"—","#6cf"],["Hinders",ahAttr||"—","#f88"]].map(([l,v,c])=><div key={l} style={{display:"flex",justifyContent:"space-between",marginBottom:"4px"}}><span style={{color:"rgba(0,255,170,0.5)"}}>{l}</span><span style={{color:c}}>{v}</span></div>)}
        {es.attachedMods.length>0&&<div style={{marginTop:"6px",borderTop:"1px solid rgba(0,255,170,0.1)",paddingTop:"4px"}}>{es.attachedMods.map(m=><div key={m.id} style={S.modTag}>⬥ {m.name}{m.modSoakBonus?` (+${m.modSoakBonus}s)`:""}{m.modEffectNotes?` — ${m.modEffectNotes}`:""}</div>)}</div>}
      </div>:<div style={{color:"rgba(0,255,170,0.3)",fontSize:"11px",fontStyle:"italic"}}>No suit equipped</div>}
    </div>
  </div></Collapsible>;
});

const MemoInventoryItem = memo(function MemoInventoryItem({
  item, tc, isEq, isMod, equipped, cantEq, editing, attaching, conf, vTargets,
  RO, mob, editItem, setEditItem,
  equipItem, removeItem, startEdit, cancelEdit, saveEdit,
  setAttachingModId, attachMod, detachMod, setConfirmDestroyKey
}) {
  return (
    <div style={{marginBottom:"4px"}}>
      <div style={{display:"flex",alignItems:"center",gap:mob?"6px":"10px",padding:mob?"6px 8px":"8px 10px",borderRadius:"4px",background:equipped?`${tc}12`:"rgba(0,255,170,0.02)",border:`1px solid ${equipped?`${tc}44`:"rgba(0,255,170,0.06)"}`}}>
        {isEq?<button onClick={()=>equipItem(item)} disabled={cantEq||RO} style={{width:"26px",height:"26px",borderRadius:"50%",border:`2px solid ${cantEq?"#555":tc}`,background:equipped?tc:"transparent",cursor:cantEq||RO?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontSize:"11px",color:equipped?"#000":(cantEq?"#555":tc),flexShrink:0,opacity:cantEq?0.4:1}}>{equipped?"✓":""}</button>:<div style={{width:mob?"0":"26px",flexShrink:0}} />}
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:"flex",alignItems:"center",gap:"6px",flexWrap:"wrap"}}><span style={{fontSize:mob?"12px":"13px",color:"#e0e0e0",fontWeight:equipped?"bold":"normal"}}>{item.name}</span>
            {item.quantity>1&&<span style={{fontSize:"10px",color:"rgba(0,255,170,0.4)"}}>×{item.quantity}</span>}
            {item.itemValue>0&&<span style={{fontSize:"10px",color:"#e8b830"}}>{item.itemValue}{item.itemCurrency}</span>}
            {equipped&&<span style={{fontSize:"8px",background:`${tc}22`,color:tc,padding:"1px 4px",borderRadius:"3px",fontFamily:"'Orbitron',sans-serif"}}>EQ</span>}
          </div>
          <div style={{fontSize:"10px",color:"rgba(0,255,170,0.3)",marginTop:"1px"}}>
            {item.type==="Weapon"&&item.weaponType&&<span>{item.weaponType} · {item.weaponDmgBase}dmg</span>}
            {item.type==="Suit"&&item.suitClass&&<span>{item.suitClass} · S:{item.suitSoak} A:{item.suitAssist} H:{item.suitHinder}</span>}
            {isMod&&<span>{item.modDmgBonus?`+${item.modDmgBonus}d `:""}{item.modSoakBonus?`+${item.modSoakBonus}s `:""}{item.modEffectNotes||""} [{item.removable?"rem":"perm"}, →{item.appliesTo}]</span>}
            {item.notes&&<span> · {item.notes}</span>}
          </div>
          {item.attachedMods?.length>0&&<div style={{marginTop:"3px"}}>{item.attachedMods.map(m=>{const dk=`${item.id}:${m.id}`,isConf=conf===dk;
            return <div key={m.id} style={{display:"flex",alignItems:"center",gap:"4px",fontSize:"10px",marginTop:"2px",flexWrap:"wrap"}}><span style={{color:"#ff0"}}>⬥ {m.name}</span><span style={{fontSize:"8px",color:m.removable?"rgba(0,255,170,0.3)":"rgba(255,80,80,0.4)"}}>{m.removable?"rem":"perm"}</span>
              {!RO&&(isConf?<><span style={{color:"#f55",fontSize:"9px",fontWeight:"bold"}}>Destroy?</span><button onClick={()=>detachMod(item.id,m.id,false)} style={{background:"rgba(255,80,80,0.15)",border:"1px solid #f55",color:"#f55",fontSize:"8px",padding:"1px 4px",borderRadius:"3px",cursor:"pointer"}}>YES</button><button onClick={()=>setConfirmDestroyKey(null)} style={{background:"none",border:"1px solid rgba(0,255,170,0.2)",color:"#0fa",fontSize:"8px",padding:"1px 4px",borderRadius:"3px",cursor:"pointer"}}>NO</button></>
              :<button onClick={()=>detachMod(item.id,m.id,m.removable)} style={{background:"none",border:`1px solid ${m.removable?"rgba(0,255,170,0.2)":"rgba(255,80,80,0.2)"}`,color:m.removable?"#0fa":"#f55",fontSize:"8px",padding:"1px 4px",borderRadius:"3px",cursor:"pointer"}}>{m.removable?"detach":"destroy"}</button>)}
            </div>})}</div>}
        </div>
        {!RO&&<div style={{display:"flex",gap:"3px",flexShrink:0,flexDirection:mob?"column":"row"}}>
          {isMod&&<Btn onClick={()=>setAttachingModId(attaching?null:item.id)} color="#ff0" style={{padding:"3px 6px",fontSize:"8px"}}>{attaching?"X":"ATT"}</Btn>}
          <Btn onClick={()=>editing?cancelEdit():startEdit(item)} color="#6cf" style={{padding:"3px 6px",fontSize:"8px"}}>{editing?"X":"EDT"}</Btn>
          <button onClick={()=>removeItem(item.id)} style={{width:"22px",height:"22px",borderRadius:"3px",border:"1px solid rgba(255,80,80,0.2)",background:"rgba(255,80,80,0.05)",cursor:"pointer",color:"#f55",fontSize:"12px",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        </div>}
      </div>
      {!RO&&attaching&&<div style={{background:"rgba(255,255,0,0.04)",border:"1px solid rgba(255,255,0,0.15)",borderRadius:"0 0 4px 4px",padding:"8px 10px",marginTop:"-2px"}}><div style={{fontSize:"10px",color:"rgba(255,255,0,0.6)",marginBottom:"5px"}}>Attach to ({item.appliesTo}):</div>{vTargets.length===0?<span style={{fontSize:"10px",color:"#555"}}>No compatible items</span>:<div style={{display:"flex",gap:"4px",flexWrap:"wrap"}}>{vTargets.map(t=><Btn key={t.id} onClick={()=>attachMod(item.id,t.id)} color="#ff0" style={{padding:"3px 8px",fontSize:"8px"}}>{t.name}</Btn>)}</div>}</div>}
      {!RO&&editing&&editItem&&<div style={{background:"rgba(100,200,255,0.04)",border:"1px solid rgba(100,200,255,0.15)",borderRadius:"0 0 4px 4px",padding:"10px",marginTop:"-2px"}}><ItemFields item={editItem} setItem={setEditItem} mob={mob} /><div style={{marginTop:"8px",display:"flex",gap:"6px"}}><Btn onClick={saveEdit} color="#6cf">SAVE</Btn><Btn onClick={cancelEdit} color="#f88">CANCEL</Btn></div></div>}
    </div>
  );
});

// ═══════════════════════════════════════════
// CHARACTER SHEET (supports readOnly)
// ═══════════════════════════════════════════

const CharacterSheet = memo(function CharacterSheet({data,onChange,readOnly=false,mob,SPECIALIZED_FULL,SPEC_TO_GENERAL_FULL,onBack}){
  const d=data;
  const RO=readOnly;
  const dataRef=useRef(d);
  dataRef.current=d;
  const set=useCallback((key,val)=>{if(RO)return;onChange({...dataRef.current,[key]:val});},[RO,onChange]);

  const ew=useMemo(()=>d.inventory.find(i=>i.id===d.equippedWeaponId)||null,[d.inventory,d.equippedWeaponId]);
  const es=useMemo(()=>d.inventory.find(i=>i.id===d.equippedSuitId)||null,[d.inventory,d.equippedSuitId]);
  const act=es?.suitClass||"";
  const aaAttr=useMemo(()=>({Heavy:"STR",Stealth:"DEX",Light:"DEX",Medium:"STR"}[act]||""),[act]);
  const ahAttr=useMemo(()=>({Heavy:"DEX",Stealth:"Soak",Light:"Soak",Medium:"None"}[act]||""),[act]);
  const suitLevels=useMemo(()=>{const l={};for(const sc of SUIT_CLASSES)l[sc]=getLevel(d.suitPoints[sc]);return l;},[d.suitPoints]);

  useEffect(()=>{if(!RO&&es&&suitLevels[es.suitClass]===null)set("equippedSuitId",null);},[suitLevels,es,RO,set]);

  const suitBonus=useMemo(()=>(!act||!SUIT_CLASSES.includes(act))?0:(suitLevels[act]??0),[act,suitLevels]);
  const suitModB=useMemo(()=>es?es.attachedMods.reduce((a,m)=>({soak:a.soak+(m.modSoakBonus||0),assist:a.assist+(m.modAssistBonus||0),hr:a.hr+(m.modHinderReduction||0)}),{soak:0,assist:0,hr:0}):{soak:0,assist:0,hr:0},[es]);
  const wModDmg=useMemo(()=>ew?ew.attachedMods.reduce((a,m)=>a+(m.modDmgBonus||0),0):0,[ew]);

  const soakMod=suitBonus+(es?.suitSoak||0)+suitModB.soak;
  const assistMod=suitBonus+(es?.suitAssist||0)+suitModB.assist;
  const hinderMod=suitBonus-Math.max(0,(es?.suitHinder||0)-suitModB.hr);

  const mods=useMemo(()=>{
    const s=d.attrs.STR,dd=d.attrs.DEX,c=d.attrs.CON,i=d.attrs.INT,w=d.attrs.WIS,ch=d.attrs.CHA;
    const LP={0:-5,1:-4,2:-3};
    let SM=lookup(s)+(c<=2?(LP[c]||0):0);if(aaAttr==="STR")SM+=assistMod;
    let DM=lookup(dd)+(s>=18?({18:-3,19:-4,20:-5}[s]||0):0);if(aaAttr==="STR")DM+=hinderMod;else if(aaAttr==="DEX")DM+=assistMod;
    return{STR:SM,DEX:DM,CON:lookup(c)+(s<=2?(LP[s]||0):0),INT:lookup(i)+(w<=2?(LP[w]||0):0),WIS:lookup(w)+(i<=2?(LP[i]||0):0),CHA:lookup(ch)+(i>=18?({18:-3,19:-5,20:-9}[i]||0):0)};
  },[d.attrs,aaAttr,assistMod,hinderMod]);

  const endV=Math.max(0,2+Math.floor((mods.STR+mods.CON)/2));
  const endurance=`${endV}G`,dodge=mods.DEX>=0?`+${mods.DEX}`:`${mods.DEX}`,soak=soakMod+(ahAttr==="Soak"?hinderMod:0);

  const specDerived=useMemo(()=>{const r={};for(const[cat,subs]of Object.entries(SPECIALIZED_FULL)){const gn=SPEC_TO_GENERAL_FULL[cat],dp=gn?Math.floor((d.skillPoints[gn]||0)*0.25):0;for(const sub of subs)r[`${cat}:${sub}`]=dp;}return r;},[d.skillPoints,SPECIALIZED_FULL,SPEC_TO_GENERAL_FULL]);
  const wDmgMod=useMemo(()=>{const wt=ew?.weaponType;if(!wt||!COMBAT_MAP[wt])return 0;const k=`Combat:${COMBAT_MAP[wt]}`,t=(d.specPoints[k]||0)+(specDerived[k]||0);return t>0?Math.floor(t/5):0;},[ew,d.specPoints,specDerived]);
  const attrXP=useMemo(()=>{let s=0;for(const a of ATTR_NAMES)s+=xpCost(d.attrs[a]);return s;},[d.attrs]);
  const skillsSpent=useMemo(()=>{let s=0;for(const sk of GENERAL_SKILLS)s+=d.skillPoints[sk.name]||0;for(const sc of SUIT_CLASSES)s+=d.suitPoints[sc]||0;for(const cat of Object.keys(SPECIALIZED_FULL))for(const sub of SPECIALIZED_FULL[cat])s+=d.specPoints[`${cat}:${sub}`]||0;return s;},[d.skillPoints,d.suitPoints,d.specPoints,SPECIALIZED_FULL]);
  const totalXP=attrXP+d.initialXP+d.newXP-skillsSpent;
  const stealthB=useMemo(()=>{if(!d.suitPoints.Stealth)return null;const l=suitLevels.Stealth;if(l===null)return null;const sb=d.skillPoints.Stealth===0?Math.ceil(mods.DEX/2):Math.floor((Math.floor(d.skillPoints.Stealth/5)+mods.DEX)/2);return Math.floor((sb+2*l)/2);},[d.suitPoints.Stealth,suitLevels.Stealth,mods.DEX,d.skillPoints]);

  // Inventory 
  const[showAddForm,setShowAddForm]=useState(false);
  const[newItem,setNewItem]=useState(blankItem());
  const[editingId,setEditingId]=useState(null);
  const[editItem,setEditItem]=useState(null);
  const[attachingModId,setAttachingModId]=useState(null);
  const[confirmDestroyKey,setConfirmDestroyKey]=useState(null);
  const[activeTab,setActiveTab]=useState("skills");

  const addItem=useCallback(()=>{
    if(RO||!newItem.name.trim())return;
    const curr = dataRef.current;
    set("inventory",[...curr.inventory,{...newItem,id:nid(),attachedMods:[]}]);
    setNewItem(blankItem());setShowAddForm(false);
  }, [RO, newItem, set]);

  const removeItem=useCallback((id)=>{
    if(RO)return;
    const curr = dataRef.current;
    const nd={...curr,inventory:curr.inventory.filter(i=>i.id!==id)};
    if(id===curr.equippedWeaponId)nd.equippedWeaponId=null;
    if(id===curr.equippedSuitId)nd.equippedSuitId=null;
    onChange(nd);
  }, [RO, onChange]);

  const equipItem=useCallback((item)=>{
    if(RO)return;
    const curr = dataRef.current;
    if(item.type==="Weapon")set("equippedWeaponId",item.id===curr.equippedWeaponId?null:item.id);
    else if(item.type==="Suit"){if(item.suitClass&&suitLevels[item.suitClass]===null)return;set("equippedSuitId",item.id===curr.equippedSuitId?null:item.id);}
  }, [RO, set, suitLevels]);

  const startEdit=useCallback((item)=>{setEditingId(item.id);setEditItem({...item});}, []);
  
  const saveEdit=useCallback(()=>{
    const curr = dataRef.current;
    set("inventory",curr.inventory.map(i=>i.id===editingId?{...editItem,id:editingId,attachedMods:i.attachedMods}:i));
    setEditingId(null);setEditItem(null);
  }, [editingId, editItem, set]);

  const cancelEdit=useCallback(()=>{setEditingId(null);setEditItem(null);}, []);

  const attachMod=useCallback((modId,targetId)=>{
    const curr = dataRef.current;
    const mod=curr.inventory.find(i=>i.id===modId);if(!mod)return;
    const md={id:mod.id,name:mod.name,removable:mod.removable,notes:mod.notes,itemValue:mod.itemValue,itemCurrency:mod.itemCurrency,modEffectNotes:mod.modEffectNotes,modDmgBonus:mod.modDmgBonus,modSoakBonus:mod.modSoakBonus,modAssistBonus:mod.modAssistBonus,modHinderReduction:mod.modHinderReduction,appliesTo:mod.appliesTo};
    set("inventory",curr.inventory.filter(i=>i.id!==modId).map(i=>i.id===targetId?{...i,attachedMods:[...i.attachedMods,md]}:i));
    setAttachingModId(null);
  }, [set]);

  const detachMod=useCallback((iid,mid,rem)=>{
    const curr = dataRef.current;
    if(!rem){const k=`${iid}:${mid}`;if(confirmDestroyKey!==k){setConfirmDestroyKey(k);return;}set("inventory",curr.inventory.map(i=>i.id===iid?{...i,attachedMods:i.attachedMods.filter(m=>m.id!==mid)}:i));setConfirmDestroyKey(null);return;}
    let dm=null;const u=curr.inventory.map(i=>{if(i.id!==iid)return i;dm=i.attachedMods.find(m=>m.id===mid);return{...i,attachedMods:i.attachedMods.filter(m=>m.id!==mid)};});
    if(dm)set("inventory",[...u,{...blankItem(),id:nid(),name:dm.name,type:"Modification",removable:dm.removable,notes:dm.notes,itemValue:dm.itemValue,itemCurrency:dm.itemCurrency,modEffectNotes:dm.modEffectNotes,modDmgBonus:dm.modDmgBonus,modSoakBonus:dm.modSoakBonus,modAssistBonus:dm.modAssistBonus,modHinderReduction:dm.modHinderReduction,appliesTo:dm.appliesTo}]);
    else set("inventory",u);
  }, [confirmDestroyKey, set]);

  const aTargets=useMemo(()=>d.inventory.filter(i=>i.type!=="Modification"),[d.inventory]);
  const skillData=useMemo(()=>GENERAL_SKILLS.map(sk=>{const pts=d.skillPoints[sk.name]||0;return{sk,pts,bonus:calcSkillBonus(sk,pts,mods),nc:calcNextCost(sk,pts,mods)};}),[d.skillPoints,mods]);

  return <div>
    {/* Back + RO banner */}
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"12px"}}>
      <Btn onClick={onBack} color="#888" style={{padding:"4px 12px"}}>← BACK</Btn>
      {RO&&<span style={{fontSize:"11px",color:"#e8b830",fontFamily:"'Orbitron',sans-serif",letterSpacing:"2px"}}>👁 DM VIEW — READ ONLY</span>}
    </div>

    {/* Header */}
    <div style={{textAlign:"center",marginBottom:mob?"14px":"20px"}}>
      <div style={{fontSize:mob?"8px":"10px",letterSpacing:mob?"4px":"8px",color:"rgba(0,255,170,0.35)",textTransform:"uppercase"}}>████ CLASSIFIED ████</div>
      <h1 style={{fontFamily:"'Orbitron',sans-serif",fontSize:mob?"20px":"28px",fontWeight:900,color:"#0fa",margin:"4px 0",letterSpacing:mob?"3px":"6px",textShadow:"0 0 20px rgba(0,255,170,0.4)"}}>PERSONNEL DOSSIER</h1>
      <div style={{display:"flex",justifyContent:"center",gap:"8px",alignItems:"center",marginTop:"6px"}}>
        <span style={S.label}>DOSSIER:</span>
        <TI value={d.charName} onChange={v=>set("charName",v)} disabled={RO} placeholder="DESIGNATION" width={mob?"150px":"200px"} style={{fontSize:mob?"14px":"16px",fontFamily:"'Orbitron',sans-serif",textAlign:"center",color:"#0fa",letterSpacing:"2px"}} />
      </div>
    </div>

    {/* Attributes + XP + Currency */}
    <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr auto",gap:mob?"0":"16px"}}>
      <Collapsible title="Attributes"><div style={{display:"grid",gridTemplateColumns:mob?"repeat(3,1fr)":"repeat(6,1fr)",gap:"8px"}}>
        {ATTR_NAMES.map(a=>{const cost=xpCost(d.attrs[a]);return <div key={a} style={{textAlign:"center"}}>
          <div style={{...S.attrLabel,fontSize:mob?"11px":"12px"}}>{a}</div>
          <NI value={d.attrs[a]} onChange={v=>set("attrs",{...d.attrs,[a]:v})} disabled={RO} min={0} max={20} width={mob?"48px":"56px"} style={{fontSize:mob?"16px":"18px",fontWeight:"bold"}} />
          <div style={{marginTop:"4px"}}><Badge val={mods[a]>=0?`+${mods[a]}`:mods[a]} color={mods[a]>0?"#0fa":mods[a]<0?"#f55":"#888"} /></div>
          <div style={{marginTop:"3px",fontSize:"10px",color:cost>0?"#5f8":cost<0?"#f88":"rgba(0,255,170,0.2)"}}>{cost>0?`+${cost}`:cost<0?`${cost}`:"—"} XP</div>
        </div>;})}
      </div></Collapsible>
      <div style={{display:"flex",flexDirection:mob?"row":"column",gap:mob?"8px":"0",minWidth:mob?undefined:"200px"}}>
        <Collapsible title="Experience" style={{flex:mob?1:undefined}}><div style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:"4px 8px",alignItems:"center",fontSize:"13px"}}>
          <span style={{color:"rgba(0,255,170,0.6)"}}>Remaining:</span><Badge val={totalXP} color={totalXP>=0?"#0fa":"#f55"} />
          <span style={{color:"rgba(0,255,170,0.6)"}}>New XP:</span><NI value={d.newXP} onChange={v=>set("newXP",v)} disabled={RO} max={9999} width="70px" />
          <span style={{color:"rgba(0,255,170,0.6)"}}>Initial:</span><NI value={d.initialXP} onChange={v=>set("initialXP",v)} disabled={RO} max={9999} width="70px" />
        </div></Collapsible>
        <Collapsible title="Currency" style={{flex:mob?1:undefined}}><div style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:"4px 8px",alignItems:"center",fontSize:"13px"}}>
          {CURRENCIES.map(c=><React.Fragment key={c}><span style={{color:"#e8b830",fontWeight:"bold"}}>{c}</span><NI value={d.currencies[c]} onChange={v=>set("currencies",{...d.currencies,[c]:v})} disabled={RO} max={999999} width="70px" /></React.Fragment>)}
        </div></Collapsible>
      </div>
    </div>

    <Collapsible title="Character Bio" defaultOpen={false}><TA value={d.bio} onChange={v=>set("bio",v)} disabled={RO} placeholder="Background, appearance, personality, goals..." rows={mob?3:5} /></Collapsible>

    <Collapsible title="Derived Stats"><div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:mob?"8px":"16px"}}>
      {[["END",endurance],["DODGE",dodge],["SOAK",soak]].map(([l,v])=><div key={l} style={{textAlign:"center"}}><div style={{fontSize:"10px",color:"rgba(0,255,170,0.5)",letterSpacing:"2px",marginBottom:"3px"}}>{l}</div><div style={{fontWeight:"bold",color:"#0fa",fontFamily:"'Orbitron',sans-serif",fontSize:mob?"18px":"22px"}}>{v}</div></div>)}
    </div><div style={{marginTop:"10px"}}><div style={{fontSize:"10px",color:"rgba(0,255,170,0.5)",letterSpacing:"2px",marginBottom:"4px"}}>INJURIES</div><TI value={d.injuries} onChange={v=>set("injuries",v)} disabled={RO} placeholder="None" width="100%" /></div></Collapsible>

    {/* Tabs */}
    <div style={{display:"flex",borderBottom:"1px solid rgba(0,255,170,0.15)"}}>
      {TABS.map(t=><button key={t.id} onClick={()=>setActiveTab(t.id)} style={{background:activeTab===t.id?"rgba(0,255,170,0.08)":"transparent",border:"1px solid rgba(0,255,170,0.15)",borderBottom:activeTab===t.id?"1px solid transparent":"1px solid rgba(0,255,170,0.15)",borderRadius:"6px 6px 0 0",padding:mob?"8px 16px":"10px 24px",cursor:"pointer",fontFamily:"'Orbitron',sans-serif",fontSize:mob?"11px":"12px",letterSpacing:"2px",color:activeTab===t.id?"#0fa":"rgba(0,255,170,0.4)",textTransform:"uppercase",flex:mob?1:undefined}}>{t.label}</button>)}
    </div>
    <div style={{border:"1px solid rgba(0,255,170,0.12)",borderTop:"none",borderRadius:"0 0 8px 8px",padding:mob?"10px":"16px",background:"rgba(0,255,170,0.02)",marginBottom:"16px"}}>

    {activeTab==="skills"&&<div>
      <MemoGeneralSkills skillData={skillData} skillPoints={d.skillPoints} set={set} RO={RO} mob={mob} />
      <MemoSuitClasses suitPoints={d.suitPoints} suitLevels={suitLevels} stealthB={stealthB} set={set} RO={RO} mob={mob} />
      <MemoSpecialized SPECIALIZED_FULL={SPECIALIZED_FULL} SPEC_TO_GENERAL_FULL={SPEC_TO_GENERAL_FULL} skillPoints={d.skillPoints} specDerived={specDerived} specPoints={d.specPoints} set={set} RO={RO} mob={mob} />
    </div>}

    {activeTab==="inventory"&&<div>
      <MemoEquipDisplay ew={ew} es={es} wDmgMod={wDmgMod} wModDmg={wModDmg} soakMod={soakMod} assistMod={assistMod} hinderMod={hinderMod} aaAttr={aaAttr} ahAttr={ahAttr} mob={mob} />

      {/* Inventory list */}
      <Collapsible title="Inventory">
        {!RO&&<div style={{marginBottom:"10px"}}><Btn onClick={()=>setShowAddForm(!showAddForm)} color={showAddForm?"#f88":"#0fa"}>{showAddForm?"✕ CANCEL":"+ ADD ITEM"}</Btn></div>}
        {!RO&&showAddForm&&<div style={{background:"rgba(0,255,170,0.04)",border:"1px solid rgba(0,255,170,0.15)",borderRadius:"6px",padding:mob?"10px":"16px",marginBottom:"14px"}}><ItemFields item={newItem} setItem={setNewItem} mob={mob} /><div style={{marginTop:"10px"}}><Btn onClick={addItem} disabled={!newItem.name.trim()}>CONFIRM</Btn></div></div>}
        {d.inventory.length===0&&<div style={{color:"rgba(0,255,170,0.25)",fontSize:"12px",fontStyle:"italic",padding:"16px 0",textAlign:"center"}}>Inventory empty</div>}
        {ITEM_TYPES.filter(tp=>d.inventory.some(i=>i.type===tp)).map(type=>{
          const items=d.inventory.filter(i=>i.type===type);const isEq=type==="Weapon"||type==="Suit";const isMod=type==="Modification";const tc=TYPE_COLORS[type]||"#0fa";
          return <div key={type} style={{marginBottom:"10px"}}><div style={{fontSize:"9px",letterSpacing:"2px",color:tc,textTransform:"uppercase",fontFamily:"'Orbitron',sans-serif",marginBottom:"5px",borderBottom:`1px solid ${tc}33`,paddingBottom:"3px"}}>{type} ({items.length})</div>
            {items.map(item=>{const equipped=item.id===d.equippedWeaponId||item.id===d.equippedSuitId;const cantEq=type==="Suit"&&item.suitClass&&suitLevels[item.suitClass]===null;const editing=editingId===item.id;const attaching=attachingModId===item.id;
              const vTargets=isMod?aTargets.filter(t=>item.appliesTo==="Any"||t.type===item.appliesTo):[];
              return <MemoInventoryItem key={item.id} item={item} tc={tc} isEq={isEq} isMod={isMod} equipped={equipped} cantEq={cantEq} editing={editing} attaching={attaching} conf={confirmDestroyKey} vTargets={vTargets} RO={RO} mob={mob} editItem={editItem} setEditItem={setEditItem} equipItem={equipItem} removeItem={removeItem} startEdit={startEdit} cancelEdit={cancelEdit} saveEdit={saveEdit} setAttachingModId={setAttachingModId} attachMod={attachMod} detachMod={detachMod} setConfirmDestroyKey={setConfirmDestroyKey} />;
            })}
          </div>;
        })}
      </Collapsible>
    </div>}
    </div>
  </div>;
});

// ═══════════════════════════════════════════
// DM PANEL
// ═══════════════════════════════════════════

const MemoCategoryCard = memo(function MemoCategoryCard({
  cat, baseSkills, customSkills, generalSkill, isBase,
  skillInputValue, setSkillInputs, addSkillToCat, removeSkill, removeCategory
}) {
  return (
    <div style={{...S.specBox,padding:"12px",marginBottom:"8px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"8px"}}>
        <div style={{display:"flex",alignItems:"center",gap:"8px"}}>
          <span style={{...S.specHeader,fontSize:"12px"}}>{cat}</span>
          {generalSkill&&<span style={{fontSize:"10px",color:"rgba(0,255,170,0.35)"}}>← {generalSkill}</span>}
          {isBase&&<span style={{fontSize:"8px",background:"rgba(0,255,170,0.1)",color:"#0fa",padding:"1px 6px",borderRadius:"3px"}}>BASE</span>}
        </div>
        {!isBase&&<Btn onClick={()=>removeCategory(cat)} color="#f55" style={{padding:"2px 8px",fontSize:"8px"}}>DEL CATEGORY</Btn>}
      </div>

      {baseSkills.length>0&&<div style={{display:"flex",gap:"4px",flexWrap:"wrap",marginBottom:"6px"}}>
        {baseSkills.map(sk=><span key={sk} style={{display:"inline-flex",alignItems:"center",gap:"4px",background:"rgba(0,255,170,0.05)",border:"1px solid rgba(0,255,170,0.1)",borderRadius:"4px",padding:"3px 8px",fontSize:"11px",color:"rgba(0,255,170,0.5)"}}>
          {sk}<span style={{fontSize:"8px",color:"rgba(0,255,170,0.2)"}}>base</span>
        </span>)}
      </div>}

      {customSkills.length>0&&<div style={{display:"flex",gap:"4px",flexWrap:"wrap",marginBottom:"6px"}}>
        {customSkills.map(sk=><span key={sk} style={{display:"inline-flex",alignItems:"center",gap:"4px",background:"rgba(232,184,48,0.08)",border:"1px solid rgba(232,184,48,0.2)",borderRadius:"4px",padding:"3px 8px",fontSize:"11px",color:"#e8b830"}}>
          {sk}<button onClick={()=>removeSkill(cat,sk)} style={{background:"none",border:"none",color:"#f55",cursor:"pointer",fontSize:"12px",padding:0}}>×</button>
        </span>)}
      </div>}

      {baseSkills.length===0&&customSkills.length===0&&<div style={{fontSize:"11px",color:"rgba(0,255,170,0.2)",fontStyle:"italic",marginBottom:"6px"}}>No skills yet</div>}

      <div style={{display:"flex",gap:"6px",alignItems:"center",marginTop:"4px"}}>
        <TI value={skillInputValue||""} onChange={v=>setSkillInputs(p=>({...p,[cat]:v}))} placeholder="New skill name" width="200px" style={{fontSize:"12px"}} />
        <Btn onClick={()=>addSkillToCat(cat)} disabled={!(skillInputValue||"").trim()} color="#0fa" style={{padding:"4px 10px",fontSize:"9px"}}>+ SKILL</Btn>
      </div>
    </div>
  );
});

function DMPanel({customSpecs,setCustomSpecs,charList,onViewChar,onBack,mob}){
  const[newCat,setNewCat]=useState("");
  const[newLink,setNewLink]=useState("");
  const[skillInputs,setSkillInputs]=useState({});

  const allCategories=useMemo(()=>{
    const cats={};
    for(const[cat,skills]of Object.entries(BASE_SPECIALIZED)){
      cats[cat]={baseSkills:skills,customSkills:customSpecs[cat]?.skills||[],generalSkill:BASE_SPEC_TO_GENERAL[cat]||customSpecs[cat]?.generalSkill||null,isBase:true};
    }
    for(const[cat,{skills,generalSkill}]of Object.entries(customSpecs)){
      if(!cats[cat])cats[cat]={baseSkills:[],customSkills:skills,generalSkill:generalSkill||null,isBase:false};
    }
    return cats;
  },[customSpecs]);

  const addCategory=useCallback(()=>{
    if(!newCat.trim()||allCategories[newCat.trim()])return;
    setCustomSpecs({...customSpecs,[newCat.trim()]:{skills:[],generalSkill:newLink||null}});
    setNewCat("");setNewLink("");
  }, [newCat, newLink, allCategories, customSpecs, setCustomSpecs]);

  const removeCategory=useCallback((cat)=>{
    if(BASE_SPECIALIZED[cat])return;
    const c={...customSpecs};delete c[cat];setCustomSpecs(c);
  }, [customSpecs, setCustomSpecs]);

  const addSkillToCat=useCallback((cat)=>{
    const val=(skillInputs[cat]||"").trim();
    if(!val)return;
    const existing=allCategories[cat];
    if([...existing.baseSkills,...existing.customSkills].includes(val))return;
    const prev=customSpecs[cat]||{skills:[],generalSkill:existing.generalSkill};
    setCustomSpecs({...customSpecs,[cat]:{...prev,skills:[...prev.skills,val]}});
    setSkillInputs(p=>({...p,[cat]:""}));
  }, [skillInputs, allCategories, customSpecs, setCustomSpecs]);

  const removeSkill=useCallback((cat,sk)=>{
    const prev=customSpecs[cat];if(!prev)return;
    setCustomSpecs({...customSpecs,[cat]:{...prev,skills:prev.skills.filter(s=>s!==sk)}});
  }, [customSpecs, setCustomSpecs]);

  const generalNames=GENERAL_SKILLS.map(s=>s.name);

  return <div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px"}}>
      <Btn onClick={onBack} color="#888" style={{padding:"4px 12px"}}>← BACK</Btn>
      <span style={{fontSize:"12px",color:"#e8b830",fontFamily:"'Orbitron',sans-serif",letterSpacing:"2px"}}>⚙ DM PANEL</span>
    </div>

    <Collapsible title="Specialized Skills Manager" accent="#e8b830">
      <div style={{fontSize:"11px",color:"rgba(0,255,170,0.4)",marginBottom:"14px"}}>Add categories or add new skills to any existing category. Custom skills appear on all character sheets.</div>

      <div style={{background:"rgba(232,184,48,0.05)",border:"1px solid rgba(232,184,48,0.15)",borderRadius:"6px",padding:"12px",marginBottom:"16px"}}>
        <div style={{fontSize:"10px",color:"#e8b830",fontFamily:"'Orbitron',sans-serif",letterSpacing:"2px",marginBottom:"8px"}}>NEW CATEGORY</div>
        <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"auto 1fr auto 1fr auto",gap:"8px",alignItems:"center"}}>
          <span style={{fontSize:"12px",color:"rgba(0,255,170,0.5)"}}>Name:</span>
          <TI value={newCat} onChange={setNewCat} placeholder="Category name" width="100%" />
          <span style={{fontSize:"12px",color:"rgba(0,255,170,0.5)"}}>Links to:</span>
          <SI value={newLink} onChange={setNewLink} options={["", ...generalNames]} width="150px" />
          <Btn onClick={addCategory} disabled={!newCat.trim()||!!allCategories[newCat.trim()]} color="#e8b830">+ ADD</Btn>
        </div>
      </div>

      {Object.entries(allCategories).map(([cat,{baseSkills,customSkills,generalSkill,isBase}])=>(
        <MemoCategoryCard key={cat} cat={cat} baseSkills={baseSkills} customSkills={customSkills} generalSkill={generalSkill} isBase={isBase} skillInputValue={skillInputs[cat]} setSkillInputs={setSkillInputs} addSkillToCat={addSkillToCat} removeSkill={removeSkill} removeCategory={removeCategory} />
      ))}
    </Collapsible>

    <Collapsible title="View Character Sheets" accent="#6cf">
      {charList.length===0&&<div style={{color:"rgba(0,255,170,0.2)",fontSize:"12px",fontStyle:"italic",padding:"10px 0"}}>No characters created yet</div>}
      <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr 1fr",gap:"10px"}}>
        {charList.map(c=>(
          <button key={c.id} onClick={()=>onViewChar(c.id)} style={{background:"rgba(100,200,255,0.05)",border:"1px solid rgba(100,200,255,0.2)",borderRadius:"6px",padding:"14px",cursor:"pointer",textAlign:"left"}}>
            <div style={{fontSize:"14px",color:"#6cf",fontFamily:"'Orbitron',sans-serif",letterSpacing:"1px",marginBottom:"4px"}}>{c.name||"Unnamed"}</div>
            <div style={{fontSize:"10px",color:"rgba(0,255,170,0.3)"}}>👁 View (read-only)</div>
          </button>
        ))}
      </div>
    </Collapsible>
  </div>;
}

// ═══════════════════════════════════════════
// LANDING PAGE
// ═══════════════════════════════════════════

function LandingPage({charList,onNewChar,onOpenChar,onOpenDM,onDeleteChar,mob}){
  return <div style={{maxWidth:"700px",margin:"0 auto"}}>
    <div style={{textAlign:"center",marginBottom:"40px"}}>
      <div style={{fontSize:"10px",letterSpacing:"8px",color:"rgba(0,255,170,0.35)",marginBottom:"8px",textTransform:"uppercase"}}>████ UNIFIED COLONIAL AUTHORITY ████</div>
      <h1 style={{fontFamily:"'Orbitron',sans-serif",fontSize:mob?"24px":"36px",fontWeight:900,color:"#0fa",margin:"0 0 8px 0",letterSpacing:"4px",textShadow:"0 0 30px rgba(0,255,170,0.4)"}}>PERSONNEL DATABASE</h1>
      <div style={{fontSize:"12px",color:"rgba(0,255,170,0.3)",letterSpacing:"2px"}}>Select a dossier or create a new dossier</div>
    </div>

    <div style={{display:"flex",gap:"10px",marginBottom:"24px",justifyContent:"center"}}>
      <Btn onClick={onNewChar} color="#0fa" style={{padding:"12px 24px",fontSize:"12px"}}>+ NEW DOSSIER</Btn>
      <Btn onClick={onOpenDM} color="#e8b830" style={{padding:"12px 24px",fontSize:"12px"}}>⚙ DM PANEL</Btn>
    </div>

    {charList.length===0&&<div style={{textAlign:"center",color:"rgba(0,255,170,0.2)",fontSize:"13px",fontStyle:"italic",padding:"30px 0"}}>No dossiers on file — create one to begin</div>}

    <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr",gap:"12px"}}>
      {charList.map(c=>(
        <div key={c.id} style={{background:"rgba(0,255,170,0.03)",border:"1px solid rgba(0,255,170,0.15)",borderRadius:"8px",padding:"16px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <button onClick={()=>onOpenChar(c.id)} style={{background:"none",border:"none",cursor:"pointer",textAlign:"left",flex:1}}>
            <div style={{fontSize:"16px",color:"#0fa",fontFamily:"'Orbitron',sans-serif",letterSpacing:"2px",marginBottom:"4px"}}>{c.name||"Unnamed"}</div>
            <div style={{fontSize:"10px",color:"rgba(0,255,170,0.3)"}}>ID: {c.id}</div>
          </button>
          <button onClick={(e)=>{e.stopPropagation();onDeleteChar(c.id);}} style={{background:"rgba(255,80,80,0.05)",border:"1px solid rgba(255,80,80,0.2)",borderRadius:"4px",width:"28px",height:"28px",cursor:"pointer",color:"#f55",fontSize:"14px",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        </div>
      ))}
    </div>
  </div>;
}

// ═══════════════════════════════════════════
// APP ROOT
// ═══════════════════════════════════════════

export default function App(){
  const[view,setView]=useState("landing"); // landing | sheet | dm | dm-view
  const[mob,setMob]=useState(false);
  const[charList,setCharList]=useState([]); // [{id,name}]
  const[activeCharId,setActiveCharId]=useState(null);
  const[activeCharData,setActiveCharData]=useState(null);
  const[customSpecs,setCustomSpecs]=useState({});
  const[loaded,setLoaded]=useState(false);
  const saveTimer=useRef(null);
  
  // Ref to hold the most current char data without triggering re-renders in goHome
  const activeDataRef = useRef(null);
  useEffect(() => {
    activeDataRef.current = activeCharData;
  }, [activeCharData]);

  // Build merged specialized skills
  const SPECIALIZED_FULL=useMemo(()=>{
    const merged={...BASE_SPECIALIZED};
    for(const[cat,{skills}]of Object.entries(customSpecs)){merged[cat]=[...(merged[cat]||[]),...skills.filter(s=>!(merged[cat]||[]).includes(s))];}
    return merged;
  },[customSpecs]);

  const SPEC_TO_GENERAL_FULL=useMemo(()=>{
    const merged={...BASE_SPEC_TO_GENERAL};
    for(const[cat,{generalSkill}]of Object.entries(customSpecs)){if(!(cat in merged))merged[cat]=generalSkill||null;}
    return merged;
  },[customSpecs]);

  // Load on mount
  useEffect(()=>{
    (async()=>{
      const cl=await store.get("charList")||[];
      const cs=await store.get("dm:customSpecs")||{};
      setCharList(cl);setCustomSpecs(cs);setLoaded(true);
    })();
  },[]);

  // Save charList + customSpecs when they change
  useEffect(()=>{if(loaded)store.set("charList",charList);},[charList,loaded]);
  useEffect(()=>{if(loaded)store.set("dm:customSpecs",customSpecs);},[customSpecs,loaded]);

  // Debounced save for active character
  const saveCharData=useCallback((data)=>{
    setActiveCharData(data);
    // Update name in charList
    setCharList(cl=>cl.map(c=>c.id===activeCharId?{...c,name:data.charName||"Unnamed"}:c));
    clearTimeout(saveTimer.current);
    saveTimer.current=setTimeout(()=>{store.set(`char:${activeCharId}`,data);},500);
  },[activeCharId]);

  const newChar=useCallback(()=>{
    const id=`op-${Date.now()}`;
    const data=defaultCharData();
    data.charName="New Dossier";
    setCharList(cl=>[...cl,{id,name:data.charName}]);
    setActiveCharId(id);setActiveCharData(data);setView("sheet");
    store.set(`char:${id}`,data);
  }, []);

  const openChar=useCallback(async(id)=>{
    const data=await store.get(`char:${id}`)||defaultCharData();
    setActiveCharId(id);setActiveCharData(data);setView("sheet");
  }, []);

  const viewChar=useCallback(async(id)=>{
    const data=await store.get(`char:${id}`)||defaultCharData();
    setActiveCharId(id);setActiveCharData(data);setView("dm-view");
  }, []);

  const deleteChar=useCallback(async(id)=>{
    setCharList(cl=>cl.filter(c=>c.id!==id));
    await store.del(`char:${id}`);
  }, []);

  const goHome=useCallback(()=>{
    // Save current data synchronously if leaving a sheet using the stable ref
    if(activeCharId && activeDataRef.current && view==="sheet"){
      store.set(`char:${activeCharId}`, activeDataRef.current);
    }
    setView("landing");
    setActiveCharId(null);
    setActiveCharData(null);
  }, [activeCharId, view]);

  if(!loaded)return <div style={{...S.root,padding:"40px",display:"flex",alignItems:"center",justifyContent:"center"}}><link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Share+Tech+Mono&display=swap" rel="stylesheet" /><div style={{fontFamily:"'Orbitron',sans-serif",color:"#0fa",fontSize:"16px",letterSpacing:"4px",animation:"pulse 1.5s infinite"}}>LOADING DATABASE...</div></div>;

  return (
    <div style={{...S.root,padding:mob?"10px":"20px"}}>
      <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Share+Tech+Mono&display=swap" rel="stylesheet" />
      <style>{`input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{opacity:1}input::placeholder,textarea::placeholder{color:rgba(0,255,170,0.25)}select option{background:#0a1a10;color:#0fa}::-webkit-scrollbar{width:6px}::-webkit-scrollbar-track{background:rgba(0,255,170,0.03)}::-webkit-scrollbar-thumb{background:rgba(0,255,170,0.15);border-radius:3px}@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}`}</style>
      <div style={S.scanline} />

      {/* Mobile toggle */}
      <button onClick={()=>setMob(!mob)} style={{position:"fixed",top:mob?8:12,right:mob?8:12,zIndex:200,background:"rgba(0,20,10,0.85)",border:"1px solid rgba(0,255,170,0.3)",borderRadius:"6px",padding:mob?"8px 10px":"6px 12px",cursor:"pointer",fontFamily:"'Orbitron',sans-serif",fontSize:"10px",letterSpacing:"1px",color:"#0fa",backdropFilter:"blur(8px)",display:"flex",alignItems:"center",gap:"6px"}}>
        <span style={{fontSize:"14px"}}>{mob?"🖥":"📱"}</span><span>{mob?"DESKTOP":"MOBILE"}</span>
      </button>

      {view==="landing"&&<LandingPage charList={charList} onNewChar={newChar} onOpenChar={openChar} onOpenDM={()=>setView("dm")} onDeleteChar={deleteChar} mob={mob} />}

      {view==="sheet"&&activeCharData&&<CharacterSheet data={activeCharData} onChange={saveCharData} mob={mob} SPECIALIZED_FULL={SPECIALIZED_FULL} SPEC_TO_GENERAL_FULL={SPEC_TO_GENERAL_FULL} onBack={goHome} />}

      {view==="dm"&&<DMPanel customSpecs={customSpecs} setCustomSpecs={setCustomSpecs} charList={charList} onViewChar={viewChar} onBack={goHome} mob={mob} />}

      {view==="dm-view"&&activeCharData&&<CharacterSheet data={activeCharData} onChange={()=>{}} readOnly={true} mob={mob} SPECIALIZED_FULL={SPECIALIZED_FULL} SPEC_TO_GENERAL_FULL={SPEC_TO_GENERAL_FULL} onBack={()=>setView("dm")} />}

      <div style={S.footer}>▲ UNIFIED COLONIAL AUTHORITY — PERSONNEL FILE — RESTRICTED ACCESS ▲</div>
    </div>
  );
}