import { useState, useEffect, useRef, useCallback } from "react";

const ROUNDS = [3,4,5,6,7,8,9,10,11,12,13];
const WILD_LABELS = ["3s","4s","5s","6s","7s","8s","9s","10s","Jacks","Queens","Kings"];
const SUIT_SYMBOLS = ["♠","♣","♥","♦","★"];
const SUIT_COLORS = ["#1a1a2e","#2d5a1b","#c0392b","#c8860a","#6b21a8"];
const PLAYER_COLORS = ["#7c3aed","#db2777","#d97706","#059669","#2563eb","#dc2626","#0891b2","#65a30d","#ea580c","#8b5cf6"];

// ─────────────────────────────────────────────
// STORAGE KEYS
// ─────────────────────────────────────────────
const KEY_SAVED_PLAYERS = "5crowns:savedPlayers";
const KEY_CURRENT_GAME  = "5crowns:currentGame";
const KEY_GAME_HISTORY  = "5crowns:gameHistory";

function storageGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function storageDelete(key) {
  try { localStorage.removeItem(key); } catch {}
}

// ─────────────────────────────────────────────
// WEB AUDIO SOUNDS  (all synthesized)
// ─────────────────────────────────────────────
function useSounds() {
  const ctxRef = useRef(null);
  const [muted, setMuted] = useState(() => storageGet("5crowns:muted", false));

  const getCtx = useCallback(() => {
    if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    if (ctxRef.current.state === "suspended") ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(m => { storageSet("5crowns:muted", !m); return !m; });
  }, []);

  // utility: play a note
  const note = useCallback((freq, type, startTime, duration, gain, ctx, dest) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.connect(g); g.connect(dest);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0, startTime);
    g.gain.linearRampToValueAtTime(gain, startTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }, []);

  const play = useCallback((fn) => {
    if (muted) return;
    try { fn(getCtx()); } catch(e) { console.warn("Audio error", e); }
  }, [muted, getCtx]);

  const sounds = {
    // soft card-deal shuffle: quick burst of filtered noise
    deal: () => play(ctx => {
      const t = ctx.currentTime;
      const dest = ctx.destination;
      [0, 0.06, 0.12, 0.18, 0.24].forEach((dt, i) => {
        note(300 + i*80, "triangle", t+dt, 0.12, 0.08, ctx, dest);
      });
      // noise burst
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i=0; i<data.length; i++) data[i] = (Math.random()*2-1)*0.15;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass"; filter.frequency.value = 2000; filter.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t+0.15);
      src.connect(filter); filter.connect(g); g.connect(dest);
      src.start(t); src.stop(t+0.15);
    }),

    // satisfying submit click + ascending chime
    submit: () => play(ctx => {
      const t = ctx.currentTime;
      const dest = ctx.destination;
      note(440, "sine", t,      0.15, 0.25, ctx, dest);
      note(554, "sine", t+0.08, 0.18, 0.2,  ctx, dest);
      note(659, "sine", t+0.16, 0.22, 0.18, ctx, dest);
    }),

    // single soft click
    click: () => play(ctx => {
      const t = ctx.currentTime;
      note(900, "sine", t, 0.06, 0.12, ctx, ctx.destination);
    }),

    // round advance — slightly brighter ascending arpeggio
    nextRound: () => play(ctx => {
      const t = ctx.currentTime;
      const dest = ctx.destination;
      const scale = [523, 659, 784, 1047];
      scale.forEach((f, i) => note(f, "triangle", t + i*0.09, 0.2, 0.15, ctx, dest));
    }),

    // tension build for Kings round warning
    kingsWild: () => play(ctx => {
      const t = ctx.currentTime;
      const dest = ctx.destination;
      [392, 440, 494, 523, 587, 659, 740, 784].forEach((f,i) =>
        note(f, "sawtooth", t + i*0.07, 0.25, 0.08, ctx, dest)
      );
    }),

    // victory fanfare
    fanfare: () => play(ctx => {
      const t = ctx.currentTime;
      const dest = ctx.destination;
      // chord swells
      [[523,659,784],[587,740,880],[659,830,988],[784,988,1175]].forEach(([a,b,c], i) => {
        const dt = t + i * 0.28;
        note(a, "triangle", dt, 0.5, 0.18, ctx, dest);
        note(b, "triangle", dt, 0.5, 0.14, ctx, dest);
        note(c, "sine",     dt, 0.5, 0.10, ctx, dest);
      });
      // final high note
      note(1568, "sine", t + 1.15, 0.8, 0.2, ctx, dest);
    }),

    // score entered (soft tap)
    scoreEnter: () => play(ctx => {
      note(660, "sine", ctx.currentTime, 0.05, 0.07, ctx, ctx.destination);
    }),
  };

  return { sounds, muted, toggleMute };
}

// ─────────────────────────────────────────────
// INJECT STYLES
// ─────────────────────────────────────────────
function InjectStyles() {
  useEffect(() => {
    const id = "fivecrowns-styles";
    if (document.getElementById(id)) return;
    const s = document.createElement("style");
    s.id = id;
    s.textContent = `
      @import url('https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@400;700;900&family=Cinzel:wght@400;600;700;900&family=Lora:ital,wght@0,400;0,600;1,400&display=swap');
      @keyframes float-suit  { 0%,100%{transform:translateY(0) rotate(0deg)} 50%{transform:translateY(-12px) rotate(4deg)} }
      @keyframes crown-glow  { 0%,100%{filter:drop-shadow(0 0 6px #f59e0b88)} 50%{filter:drop-shadow(0 0 18px #f59e0bcc)} }
      @keyframes shimmer     { 0%{background-position:200% center} 100%{background-position:-200% center} }
      @keyframes slide-in    { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
      @keyframes fade-in     { from{opacity:0} to{opacity:1} }
      @keyframes confetti-fall { to{transform:translateY(110vh) rotate(720deg);opacity:0} }
      @keyframes pop         { 0%{transform:scale(1)} 50%{transform:scale(1.12)} 100%{transform:scale(1)} }
      .crown-btn { transition:all 0.15s ease; }
      .crown-btn:hover:not(:disabled) { transform:translateY(-2px); filter:brightness(1.08); }
      .crown-btn:active:not(:disabled) { transform:translateY(0); }
      .score-input:focus { outline:none; border-color:#f59e0b!important; box-shadow:0 0 0 3px #f59e0b33; }
      .score-row-pop { animation: pop 0.3s ease; }
    `;
    document.head.appendChild(s);
  }, []);
  return null;
}

// ─────────────────────────────────────────────
// UI ATOMS
// ─────────────────────────────────────────────
const Divider = ({ color="#f59e0b" }) => (
  <div style={{display:"flex",alignItems:"center",gap:8,margin:"12px 0"}}>
    <div style={{flex:1,height:1,background:`linear-gradient(to right,transparent,${color}66)`}}/>
    <span style={{color,fontSize:14}}>♦</span>
    <div style={{flex:1,height:1,background:`linear-gradient(to left,transparent,${color}66)`}}/>
  </div>
);

const Crown = ({size=20,color="#f59e0b"}) => (
  <svg width={size} height={size*0.7} viewBox="0 0 40 28" fill={color}
    style={{animation:"crown-glow 3s ease-in-out infinite",flexShrink:0}}>
    <polygon points="0,28 8,8 20,20 32,8 40,28"/>
    <circle cx="0" cy="8" r="4"/><circle cx="20" cy="20" r="4"/><circle cx="40" cy="8" r="4"/>
    <circle cx="8" cy="8" r="3"/><circle cx="32" cy="8" r="3"/>
  </svg>
);

const SuitPip = ({suit,color,size=44}) => (
  <div style={{
    width:size,height:size*1.4,background:"#fffef5",
    border:`2px solid ${color}44`,borderRadius:6,
    display:"flex",alignItems:"center",justifyContent:"center",
    fontSize:size*0.55,color,
    boxShadow:`2px 3px 8px #00000018,0 0 0 1px ${color}22`,
    fontFamily:"Georgia,serif",userSelect:"none",
  }}>{suit}</div>
);

function WildCard({roundIndex}) {
  return (
    <div style={{
      background:"linear-gradient(135deg,#fffbeb,#fef3c7)",
      border:"2px solid #f59e0b",borderRadius:14,
      padding:"12px 18px",display:"flex",alignItems:"center",gap:14,
      boxShadow:"0 4px 16px #f59e0b33",
    }}>
      <div style={{
        width:48,height:64,
        background:"linear-gradient(160deg,#fff9e6,#fde68a)",
        border:"2px solid #f59e0b",borderRadius:8,
        display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
        boxShadow:"2px 3px 8px #f59e0b33",flexShrink:0,
      }}>
        <span style={{fontFamily:"'Cinzel Decorative',serif",fontSize:16,color:"#92400e",lineHeight:1}}>{ROUNDS[roundIndex]}</span>
        <span style={{fontSize:18,color:"#d97706",marginTop:2}}>★</span>
      </div>
      <div>
        <div style={{fontFamily:"'Cinzel',serif",fontSize:9,color:"#92400e",letterSpacing:3,textTransform:"uppercase",marginBottom:4}}>Wild This Round</div>
        <div style={{fontFamily:"'Cinzel Decorative',serif",fontSize:18,color:"#78350f",fontWeight:700}}>{WILD_LABELS[roundIndex]}</div>
        <div style={{fontFamily:"'Lora',serif",fontStyle:"italic",fontSize:12,color:"#a16207",marginTop:2}}>& Jokers are always wild</div>
      </div>
      {roundIndex === 10 && (
        <div style={{marginLeft:"auto",background:"#dc2626",color:"#fff",borderRadius:8,padding:"4px 8px",fontFamily:"'Cinzel',serif",fontSize:9,letterSpacing:1,textAlign:"center",lineHeight:1.4}}>
          FINAL<br/>ROUND
        </div>
      )}
    </div>
  );
}

function ScoreInput({value,onChange,disabled}) {
  return (
    <input type="number" min="0" value={value}
      onChange={e=>onChange(e.target.value)} disabled={disabled}
      className="score-input"
      style={{
        width:70,padding:"9px 6px",textAlign:"center",
        fontFamily:"'Cinzel',serif",fontSize:17,fontWeight:700,
        border:`2px solid ${disabled?"#e5e7eb":"#d1d5db"}`,borderRadius:10,
        background:disabled?"#f9fafb":"#fff",
        color:disabled?"#9ca3af":"#1f2937",
        transition:"border-color 0.2s,box-shadow 0.2s",
      }}
    />
  );
}

// Mute button
function MuteBtn({muted, onToggle}) {
  return (
    <button onClick={onToggle} className="crown-btn" title={muted?"Unmute":"Mute"} style={{
      background:"transparent",border:"2px solid #ffffff33",borderRadius:8,
      color:"#c4b5fd",fontSize:16,cursor:"pointer",padding:"4px 8px",lineHeight:1,
    }}>{muted ? "🔇" : "🔊"}</button>
  );
}

// ─────────────────────────────────────────────
// CONFETTI
// ─────────────────────────────────────────────
function Confetti({active}) {
  const [pieces,setPieces]=useState([]);
  useEffect(()=>{
    if(!active) return;
    const colors=["#f59e0b","#dc2626","#7c3aed","#059669","#db2777","#2563eb"];
    setPieces(Array.from({length:90},(_,i)=>({
      id:i,left:`${Math.random()*100}%`,
      color:colors[i%colors.length],
      size:Math.random()*10+6,
      delay:Math.random()*2,
      duration:Math.random()*2+2,
      shape:i%3,
    })));
    const t=setTimeout(()=>setPieces([]),6000);
    return()=>clearTimeout(t);
  },[active]);
  if(!pieces.length) return null;
  return (
    <div style={{position:"fixed",inset:0,pointerEvents:"none",zIndex:9999,overflow:"hidden"}}>
      {pieces.map(p=>(
        <div key={p.id} style={{
          position:"absolute",top:"-20px",left:p.left,
          width:p.size,height:p.size,background:p.color,
          borderRadius:p.shape===0?"50%":p.shape===1?"2px":"0",
          animation:`confetti-fall ${p.duration}s ${p.delay}s ease-in forwards`,
          transform:`rotate(${Math.random()*360}deg)`,
        }}/>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────
// SETUP SCREEN
// ─────────────────────────────────────────────
function SetupScreen({onStart, sounds, muted, toggleMute}) {
  const [count,setCount]=useState("");
  const [names,setNames]=useState([]);
  const [savedPlayers,setSavedPlayers]=useState(()=>storageGet(KEY_SAVED_PLAYERS,[]));
  const [resumeData,setResumeData]=useState(()=>storageGet(KEY_CURRENT_GAME,null));
  const [gameHistory,setGameHistory]=useState(()=>storageGet(KEY_GAME_HISTORY,[]));
  const [showHistory,setShowHistory]=useState(false);
  const valid=names.length>=2&&names.every(n=>n.trim().length>0);

  const handleCount=val=>{
    const n=parseInt(val)||0;
    setCount(val);
    setNames(arr=>{const next=[...arr];while(next.length<n)next.push("");return next.slice(0,n);});
  };

  const loadPreset=()=>{
    if(!savedPlayers.length) return;
    sounds.click();
    const n=savedPlayers.length;
    setCount(String(n));
    setNames([...savedPlayers]);
  };

  const savePreset=()=>{
    if(!valid) return;
    sounds.click();
    const trimmed=names.map(n=>n.trim());
    storageSet(KEY_SAVED_PLAYERS,trimmed);
    setSavedPlayers(trimmed);
  };

  const handleStart=()=>{
    sounds.deal();
    const trimmed=names.map(n=>n.trim());
    // save as preset automatically
    storageSet(KEY_SAVED_PLAYERS,trimmed);
    onStart(trimmed);
  };

  const handleResume=()=>{
    sounds.deal();
    onStart(resumeData.players, resumeData);
  };

  const clearHistory=()=>{
    storageDelete(KEY_GAME_HISTORY);
    setGameHistory([]);
  };

  const dismissResume=()=>{
    storageDelete(KEY_CURRENT_GAME);
    setResumeData(null);
  };

  return (
    <div style={{
      minHeight:"100vh",
      background:"linear-gradient(160deg,#1a0533 0%,#2d0a5e 40%,#1a0533 100%)",
      display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
      padding:"24px 16px",position:"relative",overflow:"hidden",
    }}>
      {[...SUIT_SYMBOLS,...SUIT_SYMBOLS].map((s,i)=>(
        <div key={i} style={{
          position:"absolute",left:`${(i*13.7+3)%100}%`,top:`${(i*17.3+5)%100}%`,
          fontSize:36+(i%4)*16,color:SUIT_COLORS[i%5],opacity:0.07,
          fontFamily:"Georgia,serif",
          animation:`float-suit ${4+(i%3)*1.5}s ease-in-out ${i*0.4}s infinite`,
          userSelect:"none",pointerEvents:"none",
        }}>{s}</div>
      ))}

      {/* mute toggle top right */}
      <div style={{position:"absolute",top:16,right:16,zIndex:10}}>
        <MuteBtn muted={muted} onToggle={toggleMute}/>
      </div>

      <div style={{position:"relative",zIndex:1,width:"100%",maxWidth:460}}>
        {/* Logo */}
        <div style={{textAlign:"center",marginBottom:28}}>
          <div style={{display:"flex",justifyContent:"center",alignItems:"flex-end",gap:6,marginBottom:12}}>
            {SUIT_SYMBOLS.map((s,i)=>(
              <SuitPip key={i} suit={s} color={["#e2e8f0","#166534","#dc2626","#d97706","#7c3aed"][i]} size={38}/>
            ))}
          </div>
          <h1 style={{
            fontFamily:"'Cinzel Decorative',serif",fontSize:40,margin:"8px 0 0",
            background:"linear-gradient(135deg,#fcd34d 0%,#f59e0b 40%,#fbbf24 70%,#fcd34d 100%)",
            backgroundSize:"200% auto",
            WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent",
            animation:"shimmer 4s linear infinite",letterSpacing:3,lineHeight:1.2,
          }}>5 Crowns</h1>
          <div style={{fontFamily:"'Cinzel',serif",fontSize:11,color:"#c4b5fd",letterSpacing:5,marginTop:4,textTransform:"uppercase"}}>Score Tracker</div>
          <div style={{fontFamily:"'Lora',serif",fontStyle:"italic",fontSize:12,color:"#8b5cf6",marginTop:6}}>
            "The Game Isn't Over 'Til the Kings Go Wild!"
          </div>
        </div>

        {/* Resume banner */}
        {resumeData && (
          <div style={{
            background:"linear-gradient(135deg,#fef3c7,#fde68a)",
            border:"2px solid #f59e0b",borderRadius:14,padding:"14px 16px",
            marginBottom:16,animation:"slide-in 0.3s ease",
          }}>
            <div style={{fontFamily:"'Cinzel',serif",fontSize:11,color:"#92400e",letterSpacing:2,marginBottom:6,textTransform:"uppercase"}}>Game In Progress</div>
            <div style={{fontFamily:"'Lora',serif",fontSize:13,color:"#78350f",marginBottom:10}}>
              Round {resumeData.currentRound+1}/11 · {resumeData.players.join(", ")}
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={handleResume} className="crown-btn" style={{
                flex:1,padding:"9px",borderRadius:10,border:"none",
                background:"linear-gradient(135deg,#7c3aed,#db2777)",
                color:"#fff",fontFamily:"'Cinzel',serif",fontSize:11,letterSpacing:1,cursor:"pointer",
              }}>▶ Resume Game</button>
              <button onClick={dismissResume} className="crown-btn" style={{
                padding:"9px 14px",borderRadius:10,border:"2px solid #f59e0b",
                background:"transparent",color:"#92400e",fontFamily:"'Cinzel',serif",fontSize:11,cursor:"pointer",
              }}>✕</button>
            </div>
          </div>
        )}

        {/* Main panel */}
        <div style={{
          background:"rgba(255,255,255,0.97)",borderRadius:20,
          border:"3px solid #f59e0b66",padding:28,
          boxShadow:"0 20px 60px #00000060",
        }}>
          <div style={{display:"flex",justifyContent:"center",marginBottom:12}}>
            <Crown size={26}/>
          </div>
          <Divider/>

          {/* Saved preset */}
          {savedPlayers.length >= 2 && (
            <div style={{marginBottom:16,padding:"10px 12px",background:"#f5f3ff",borderRadius:10,border:"1px solid #e9d5ff"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div>
                  <div style={{fontFamily:"'Cinzel',serif",fontSize:9,color:"#6b21a8",letterSpacing:2,textTransform:"uppercase",marginBottom:2}}>Saved Players</div>
                  <div style={{fontFamily:"'Lora',serif",fontSize:13,color:"#374151"}}>{savedPlayers.join(", ")}</div>
                </div>
                <button onClick={loadPreset} className="crown-btn" style={{
                  padding:"7px 12px",borderRadius:8,border:"2px solid #7c3aed",
                  background:"transparent",color:"#7c3aed",fontFamily:"'Cinzel',serif",
                  fontSize:10,letterSpacing:1,cursor:"pointer",whiteSpace:"nowrap",
                }}>Load</button>
              </div>
            </div>
          )}

          <label style={{fontFamily:"'Cinzel',serif",fontSize:11,color:"#6b7280",letterSpacing:2,display:"block",marginBottom:8,textTransform:"uppercase"}}>
            Number of Players
          </label>
          <input
            type="number" min="2" max="10" value={count}
            onChange={e=>handleCount(e.target.value)}
            placeholder="Enter a number…"
            className="score-input"
            style={{
              width:"100%",padding:"12px 16px",borderRadius:10,
              border:"2px solid #e5e7eb",fontSize:18,
              fontFamily:"'Cinzel',serif",fontWeight:600,
              boxSizing:"border-box",marginBottom:16,
              background:"#fafafa",color:"#1f2937",
            }}
          />

          {names.length>=2 && (
            <div style={{marginBottom:20,animation:"slide-in 0.3s ease"}}>
              <label style={{fontFamily:"'Cinzel',serif",fontSize:11,color:"#6b7280",letterSpacing:2,display:"block",marginBottom:10,textTransform:"uppercase"}}>Player Names</label>
              {names.map((name,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                  <div style={{
                    width:30,height:30,borderRadius:"50%",background:PLAYER_COLORS[i%10],
                    display:"flex",alignItems:"center",justifyContent:"center",
                    color:"#fff",fontFamily:"'Cinzel Decorative',serif",fontSize:11,fontWeight:700,
                    flexShrink:0,boxShadow:`0 2px 8px ${PLAYER_COLORS[i%10]}66`,
                  }}>{i+1}</div>
                  <input value={name}
                    onChange={e=>{const n=[...names];n[i]=e.target.value;setNames(n);}}
                    placeholder={`Player ${i+1}`}
                    className="score-input"
                    style={{
                      flex:1,padding:"10px 14px",borderRadius:10,
                      border:"2px solid #e5e7eb",fontSize:15,
                      fontFamily:"'Cinzel',serif",color:"#1f2937",background:"#fafafa",
                    }}
                  />
                </div>
              ))}
              <button onClick={savePreset} className="crown-btn" style={{
                marginTop:4,padding:"7px 14px",borderRadius:8,border:"2px solid #7c3aed",
                background:"transparent",color:"#7c3aed",fontFamily:"'Cinzel',serif",
                fontSize:10,letterSpacing:1,cursor:valid?"pointer":"not-allowed",
                opacity:valid?1:0.4,
              }}>💾 Save as Preset</button>
            </div>
          )}

          <Divider/>
          <button disabled={!valid} onClick={handleStart} className="crown-btn" style={{
            width:"100%",padding:"14px",borderRadius:12,border:"none",
            background:valid?"linear-gradient(135deg,#7c3aed,#db2777)":"#e5e7eb",
            color:valid?"#fff":"#9ca3af",
            fontSize:13,fontFamily:"'Cinzel Decorative',serif",
            cursor:valid?"pointer":"not-allowed",
            boxShadow:valid?"0 4px 20px #7c3aed55":"none",letterSpacing:2,
          }}>Begin the Game ♛</button>
        </div>

        {/* Game history */}
        {gameHistory.length>0 && (
          <div style={{marginTop:16}}>
            <button onClick={()=>setShowHistory(h=>!h)} className="crown-btn" style={{
              width:"100%",padding:"10px",borderRadius:12,border:"2px solid #ffffff22",
              background:"transparent",color:"#c4b5fd",fontFamily:"'Cinzel',serif",
              fontSize:10,letterSpacing:2,cursor:"pointer",
            }}>{showHistory?"▲ Hide Past Games":"▼ Past Games"} ({gameHistory.length})</button>

            {showHistory && (
              <div style={{
                background:"rgba(255,255,255,0.95)",borderRadius:16,padding:20,marginTop:8,
                animation:"slide-in 0.3s ease",
              }}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                  <h3 style={{fontFamily:"'Cinzel Decorative',serif",margin:0,fontSize:13,color:"#1f2937"}}>Game History</h3>
                  <button onClick={clearHistory} style={{
                    background:"none",border:"none",color:"#ef4444",cursor:"pointer",
                    fontFamily:"'Cinzel',serif",fontSize:10,letterSpacing:1,
                  }}>Clear All</button>
                </div>
                {[...gameHistory].reverse().map((g,i)=>(
                  <div key={i} style={{
                    padding:"10px 12px",borderRadius:10,marginBottom:8,
                    background:"#f9fafb",border:"1px solid #e5e7eb",
                  }}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:4}}>
                      <div style={{fontFamily:"'Cinzel',serif",fontSize:10,color:"#6b7280",letterSpacing:1}}>
                        {new Date(g.date).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}
                      </div>
                      <div style={{
                        background:"linear-gradient(135deg,#fef3c7,#fde68a)",
                        border:"1px solid #f59e0b",borderRadius:6,
                        padding:"2px 8px",fontFamily:"'Cinzel Decorative',serif",
                        fontSize:10,color:"#92400e",
                      }}>🏆 {g.winner}</div>
                    </div>
                    <div style={{fontFamily:"'Lora',serif",fontSize:12,color:"#374151"}}>
                      {g.players.map((p,pi)=>(
                        <span key={pi} style={{color:PLAYER_COLORS[pi%10],marginRight:8,fontWeight:g.winner===p?700:400}}>
                          {p}: {g.totals[pi]}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────
export default function App() {
  const [screen,setScreen]=useState("setup");
  const [players,setPlayers]=useState([]);
  const [scores,setScores]=useState([]);
  const [currentRound,setCurrentRound]=useState(0);
  const [inputs,setInputs]=useState([]);
  const [showHistory,setShowHistory]=useState(false);
  const [confetti,setConfetti]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const { sounds, muted, toggleMute } = useSounds();

  // Persist current game state on every meaningful change
  useEffect(()=>{
    if(screen!=="game") return;
    storageSet(KEY_CURRENT_GAME,{players,scores,currentRound,submitted});
  },[screen,players,scores,currentRound,submitted]);

  const startGame=(names, resume=null)=>{
    setPlayers(names);
    if(resume){
      setScores(resume.scores);
      setCurrentRound(resume.currentRound);
      setSubmitted(resume.submitted);
      setInputs(Array(names.length).fill(""));
    } else {
      setScores(Array.from({length:11},()=>Array(names.length).fill(null)));
      setCurrentRound(0);
      setInputs(Array(names.length).fill(""));
      setSubmitted(false);
    }
    setScreen("game");
    // deal sound after short delay (lets context resume)
    setTimeout(()=>sounds.deal(), 150);
  };

  const totals=players.map((_,pi)=>scores.reduce((s,row)=>s+(row[pi]??0),0));
  const leaderboard=[...players.map((name,i)=>({name,total:totals[i],color:PLAYER_COLORS[i%10],index:i}))].sort((a,b)=>a.total-b.total);

  const submitRound=()=>{
    const vals=inputs.map(v=>parseInt(v)||0);
    setScores(s=>s.map((row,ri)=>ri===currentRound?vals:row));
    setSubmitted(true);
    sounds.submit();
    if(currentRound===10){
      setTimeout(()=>{
        // save to history
        const newTotals=players.map((_,pi)=>[...scores.slice(0,10).reduce((s,row)=>s.map((v,i)=>v+(row[i]??0)),Array(players.length).fill(0)),[...vals]][1][pi]);
        // simpler: just use running totals after save
        const finalTotals=players.map((_,pi)=>
          scores.map((row,ri)=>ri===currentRound?vals[pi]:(row[pi]??0)).reduce((a,b)=>a+b,0)
        );
        const winnerIdx=finalTotals.indexOf(Math.min(...finalTotals));
        const historyEntry={
          date:Date.now(),
          players:[...players],
          totals:finalTotals,
          winner:players[winnerIdx],
          scores:scores.map((row,ri)=>ri===currentRound?vals:row),
        };
        const prev=storageGet(KEY_GAME_HISTORY,[]);
        storageSet(KEY_GAME_HISTORY,[...prev,historyEntry]);
        storageDelete(KEY_CURRENT_GAME);
        setScreen("final");
        setConfetti(true);
        sounds.fanfare();
      },400);
    }
  };

  const nextRound=()=>{
    const next=currentRound+1;
    setCurrentRound(next);
    setInputs(Array(players.length).fill(""));
    setSubmitted(false);
    if(next===10) sounds.kingsWild();
    else sounds.nextRound();
  };

  const resetGame=()=>{
    storageDelete(KEY_CURRENT_GAME);
    setScreen("setup");
    setConfetti(false);
    sounds.click();
  };

  if(screen==="setup") return (
    <><InjectStyles/><SetupScreen onStart={startGame} sounds={sounds} muted={muted} toggleMute={toggleMute}/></>
  );

  const allFilled=inputs.every(v=>v!=="");

  // ── FINAL SCREEN ──────────────────────────────
  if(screen==="final"){
    const winner=leaderboard[0];
    // recalc totals fresh from saved scores
    const finalTotals=players.map((_,pi)=>scores.reduce((s,row)=>s+(row[pi]??0),0));
    const finalBoard=[...players.map((name,i)=>({name,total:finalTotals[i],color:PLAYER_COLORS[i%10],index:i}))].sort((a,b)=>a.total-b.total);

    return (
      <>
        <InjectStyles/>
        <Confetti active={confetti}/>
        <div style={{minHeight:"100vh",background:"linear-gradient(160deg,#1a0533 0%,#2d0a5e 50%,#1a0533 100%)",fontFamily:"'Cinzel',serif",padding:"24px 16px 48px"}}>
          <div style={{maxWidth:540,margin:"0 auto"}}>
            {/* mute */}
            <div style={{display:"flex",justifyContent:"flex-end",marginBottom:12}}>
              <MuteBtn muted={muted} onToggle={toggleMute}/>
            </div>

            <div style={{textAlign:"center",marginBottom:28}}>
              <div style={{fontSize:56,marginBottom:8}}>♛</div>
              <h1 style={{
                fontFamily:"'Cinzel Decorative',serif",fontSize:28,margin:"0 0 8px",
                background:"linear-gradient(135deg,#fcd34d,#f59e0b,#fbbf24)",
                backgroundSize:"200% auto",
                WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent",
                animation:"shimmer 3s linear infinite",
              }}>Game Over!</h1>
              <div style={{fontFamily:"'Lora',serif",fontStyle:"italic",color:"#c4b5fd",fontSize:14,marginBottom:4}}>
                The Kings have gone wild — and the winner is…
              </div>
              <div style={{fontFamily:"'Cinzel Decorative',serif",fontSize:22,color:finalBoard[0].color,textShadow:`0 0 20px ${finalBoard[0].color}88`,margin:"6px 0 2px"}}>
                {finalBoard[0].name}
              </div>
              <div style={{fontFamily:"'Cinzel',serif",fontSize:13,color:"#e5e7eb"}}>with {finalBoard[0].total} points</div>
            </div>

            <div style={{background:"rgba(255,255,255,0.97)",borderRadius:20,padding:24,border:"2px solid #f59e0b44",boxShadow:"0 8px 40px #00000050",marginBottom:16}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
                <Crown size={20}/><h2 style={{fontFamily:"'Cinzel Decorative',serif",margin:0,fontSize:15,color:"#1f2937"}}>Final Standings</h2>
              </div>
              {finalBoard.map((p,rank)=>(
                <div key={p.index} style={{
                  display:"flex",alignItems:"center",gap:12,
                  padding:"10px 12px",borderRadius:12,marginBottom:8,
                  background:rank===0?"linear-gradient(135deg,#fef3c7,#fde68a)":"#f9fafb",
                  border:rank===0?"2px solid #f59e0b":"2px solid transparent",
                  boxShadow:rank===0?"0 2px 12px #f59e0b33":"none",
                }}>
                  <span style={{fontSize:20,width:28,textAlign:"center"}}>{["🥇","🥈","🥉"][rank]||`${rank+1}.`}</span>
                  <div style={{width:32,height:32,borderRadius:"50%",background:p.color,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontFamily:"'Cinzel Decorative',serif",fontSize:12,flexShrink:0}}>{p.name[0]}</div>
                  <span style={{flex:1,fontFamily:"'Cinzel',serif",fontSize:14,color:"#1f2937",fontWeight:600}}>{p.name}</span>
                  <span style={{fontFamily:"'Cinzel Decorative',serif",fontSize:18,fontWeight:700,color:rank===0?"#92400e":"#374151"}}>{p.total}</span>
                </div>
              ))}
            </div>

            {/* round history */}
            <div style={{background:"rgba(255,255,255,0.97)",borderRadius:20,padding:24,border:"2px solid #ffffff11",boxShadow:"0 8px 40px #00000050",marginBottom:20,overflowX:"auto"}}>
              <h2 style={{fontFamily:"'Cinzel Decorative',serif",margin:"0 0 16px",fontSize:14,color:"#1f2937"}}>Round History</h2>
              <table style={{width:"100%",borderCollapse:"collapse",fontFamily:"'Lora',serif",fontSize:14}}>
                <thead>
                  <tr>
                    <th style={{textAlign:"left",padding:"5px 8px",color:"#6b7280",fontFamily:"'Cinzel',serif",fontSize:10,letterSpacing:1}}>ROUND</th>
                    {players.map((name,i)=>(
                      <th key={i} style={{padding:"5px 8px",color:PLAYER_COLORS[i%10],textAlign:"center",fontFamily:"'Cinzel',serif",fontSize:10}}>{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROUNDS.map((r,ri)=>(
                    <tr key={ri} style={{borderTop:"1px solid #f3f4f6"}}>
                      <td style={{padding:"6px 8px",color:"#374151",fontWeight:600,whiteSpace:"nowrap"}}>{WILD_LABELS[ri]}</td>
                      {players.map((_,pi)=>(
                        <td key={pi} style={{padding:"6px 8px",textAlign:"center",color:"#374151"}}>{scores[ri][pi]??"—"}</td>
                      ))}
                    </tr>
                  ))}
                  <tr style={{borderTop:"2px solid #e5e7eb"}}>
                    <td style={{padding:"8px",fontFamily:"'Cinzel',serif",fontWeight:700,color:"#374151",fontSize:11,letterSpacing:1}}>TOTAL</td>
                    {finalTotals.map((t,i)=>(
                      <td key={i} style={{padding:"8px",textAlign:"center",fontFamily:"'Cinzel Decorative',serif",fontWeight:700,color:PLAYER_COLORS[i%10],fontSize:15}}>{t}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <button onClick={resetGame} className="crown-btn" style={{
              width:"100%",padding:14,borderRadius:14,border:"none",
              background:"linear-gradient(135deg,#7c3aed,#db2777)",
              color:"#fff",fontSize:13,fontFamily:"'Cinzel Decorative',serif",
              cursor:"pointer",boxShadow:"0 4px 20px #7c3aed55",letterSpacing:2,
            }}>New Game ♛</button>
          </div>
        </div>
      </>
    );
  }

  // ── GAME SCREEN ───────────────────────────────
  return (
    <>
      <InjectStyles/>
      <div style={{minHeight:"100vh",background:"linear-gradient(160deg,#fdf8ff 0%,#f3f0ff 50%,#fefce8 100%)",padding:"16px 16px 48px"}}>
        <div style={{maxWidth:540,margin:"0 auto"}}>

          {/* Header */}
          <div style={{
            background:"linear-gradient(135deg,#1a0533,#2d0a5e)",borderRadius:18,
            padding:"14px 18px",display:"flex",alignItems:"center",justifyContent:"space-between",
            marginBottom:16,boxShadow:"0 4px 20px #2d0a5e44",
          }}>
            <div>
              <div style={{
                fontFamily:"'Cinzel Decorative',serif",fontSize:20,
                background:"linear-gradient(135deg,#fcd34d,#f59e0b,#fbbf24)",
                backgroundSize:"200% auto",
                WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent",
                animation:"shimmer 4s linear infinite",letterSpacing:2,
              }}>5 Crowns</div>
              <div style={{fontFamily:"'Lora',serif",fontStyle:"italic",fontSize:11,color:"#c4b5fd",marginTop:2}}>
                Round {currentRound+1} of 11 · {WILD_LABELS[currentRound]} are Wild
              </div>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <div style={{display:"flex",gap:4}}>
                {SUIT_SYMBOLS.map((s,i)=>(
                  <SuitPip key={i} suit={s} color={["#94a3b8","#166534","#dc2626","#d97706","#7c3aed"][i]} size={26}/>
                ))}
              </div>
              <MuteBtn muted={muted} onToggle={toggleMute}/>
            </div>
          </div>

          {/* Progress */}
          <div style={{background:"#e5e7eb",borderRadius:99,height:8,marginBottom:20,overflow:"hidden",position:"relative"}}>
            <div style={{
              height:"100%",borderRadius:99,
              background:"linear-gradient(90deg,#7c3aed,#db2777,#f59e0b)",
              width:`${((currentRound+(submitted?1:0))/11)*100}%`,
              transition:"width 0.5s ease",boxShadow:"0 0 8px #7c3aed55",
            }}/>
          </div>

          <WildCard roundIndex={currentRound}/>
          <div style={{height:12}}/>

          {/* Score entry */}
          <div style={{background:"#fff",borderRadius:20,padding:24,boxShadow:"0 4px 24px #0000001a",border:"2px solid #f3e8ff",marginBottom:16}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
              <Crown size={18}/>
              <h2 style={{fontFamily:"'Cinzel Decorative',serif",margin:0,fontSize:14,color:"#1f2937"}}>Round {currentRound+1} Scores</h2>
            </div>
            <Divider/>
            <div style={{display:"flex",flexDirection:"column",gap:10,marginTop:4}}>
              {players.map((name,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:12}}>
                  <div style={{
                    width:34,height:34,borderRadius:"50%",background:PLAYER_COLORS[i%10],
                    display:"flex",alignItems:"center",justifyContent:"center",
                    color:"#fff",fontFamily:"'Cinzel Decorative',serif",fontSize:12,
                    flexShrink:0,boxShadow:`0 2px 8px ${PLAYER_COLORS[i%10]}55`,
                  }}>{name[0].toUpperCase()}</div>
                  <span style={{flex:1,fontFamily:"'Cinzel',serif",fontSize:15,color:"#1f2937",fontWeight:600}}>{name}</span>
                  <ScoreInput
                    value={inputs[i]}
                    onChange={val=>{
                      const n=[...inputs];n[i]=val;setInputs(n);
                      if(val!=="") sounds.scoreEnter();
                    }}
                    disabled={submitted}
                  />
                </div>
              ))}
            </div>
            <Divider/>
            {!submitted?(
              <button disabled={!allFilled} onClick={submitRound} className="crown-btn" style={{
                width:"100%",padding:"13px",borderRadius:12,border:"none",
                background:allFilled?"linear-gradient(135deg,#7c3aed,#db2777)":"#e5e7eb",
                color:allFilled?"#fff":"#9ca3af",
                fontSize:12,fontFamily:"'Cinzel Decorative',serif",
                cursor:allFilled?"pointer":"not-allowed",
                boxShadow:allFilled?"0 4px 16px #7c3aed44":"none",letterSpacing:2,
              }}>Submit Round ♦</button>
            ):(
              <button onClick={nextRound} className="crown-btn" style={{
                width:"100%",padding:"13px",borderRadius:12,border:"none",
                background:"linear-gradient(135deg,#059669,#0891b2)",
                color:"#fff",fontSize:12,fontFamily:"'Cinzel Decorative',serif",
                cursor:"pointer",boxShadow:"0 4px 16px #05996944",letterSpacing:2,
              }}>{currentRound<10?"Next Round ♦":"Final Results ♛"}</button>
            )}
          </div>

          {/* Leaderboard */}
          <div style={{background:"#fff",borderRadius:20,padding:20,boxShadow:"0 4px 24px #0000001a",border:"2px solid #fef3c7",marginBottom:12}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
              <Crown size={18}/><h2 style={{fontFamily:"'Cinzel Decorative',serif",margin:0,fontSize:14,color:"#1f2937"}}>Leaderboard</h2>
            </div>
            <Divider color="#f59e0b"/>
            {leaderboard.map((p,rank)=>(
              <div key={p.index} style={{
                display:"flex",alignItems:"center",gap:10,
                padding:"9px 10px",borderRadius:10,marginBottom:6,
                background:rank===0?"linear-gradient(135deg,#fef9c3,#fde68a)":"#f9fafb",
                border:rank===0?"2px solid #f59e0b":"2px solid transparent",
              }}>
                <span style={{fontSize:18,width:26,textAlign:"center"}}>{["🥇","🥈","🥉"][rank]||`${rank+1}.`}</span>
                <div style={{width:28,height:28,borderRadius:"50%",background:p.color,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontFamily:"'Cinzel Decorative',serif",fontSize:11,flexShrink:0}}>{p.name[0]}</div>
                <span style={{flex:1,fontFamily:"'Cinzel',serif",fontSize:14,color:"#1f2937",fontWeight:600}}>{p.name}</span>
                <span style={{fontFamily:"'Cinzel Decorative',serif",fontSize:17,fontWeight:700,color:rank===0?"#92400e":"#374151"}}>{p.total}</span>
              </div>
            ))}
          </div>

          {/* History */}
          <button onClick={()=>{setShowHistory(h=>!h);sounds.click();}} className="crown-btn" style={{
            width:"100%",padding:"11px",borderRadius:12,border:"2px solid #e5e7eb",
            background:"#fff",color:"#6b7280",fontSize:11,fontFamily:"'Cinzel',serif",
            cursor:"pointer",marginBottom:8,letterSpacing:2,
          }}>{showHistory?"▲  Hide Round History":"▼  Show Round History"}</button>

          {showHistory&&(
            <div style={{background:"#fff",borderRadius:20,padding:20,boxShadow:"0 4px 24px #0000001a",border:"2px solid #f3f4f6",overflowX:"auto",marginBottom:8,animation:"slide-in 0.2s ease"}}>
              <table style={{width:"100%",borderCollapse:"collapse",fontFamily:"'Lora',serif",fontSize:13}}>
                <thead>
                  <tr>
                    <th style={{textAlign:"left",padding:"5px 8px",color:"#9ca3af",fontFamily:"'Cinzel',serif",fontSize:9,letterSpacing:1}}>ROUND</th>
                    {players.map((name,i)=>(
                      <th key={i} style={{padding:"5px 8px",color:PLAYER_COLORS[i%10],textAlign:"center",fontFamily:"'Cinzel',serif",fontSize:9}}>{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROUNDS.map((r,ri)=>(
                    <tr key={ri} style={{borderTop:"1px solid #f3f4f6",opacity:ri>currentRound?0.3:1}}>
                      <td style={{padding:"5px 8px",color:"#374151",fontWeight:600}}>{WILD_LABELS[ri]}</td>
                      {players.map((_,pi)=>(
                        <td key={pi} style={{padding:"5px 8px",textAlign:"center",color:"#374151"}}>{scores[ri][pi]??"-"}</td>
                      ))}
                    </tr>
                  ))}
                  <tr style={{borderTop:"2px solid #e5e7eb"}}>
                    <td style={{padding:"7px 8px",fontFamily:"'Cinzel',serif",fontWeight:700,color:"#374151",fontSize:10,letterSpacing:1}}>TOTAL</td>
                    {totals.map((t,i)=>(
                      <td key={i} style={{padding:"7px 8px",textAlign:"center",fontFamily:"'Cinzel Decorative',serif",fontWeight:700,color:PLAYER_COLORS[i%10],fontSize:14}}>{t}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <button onClick={resetGame} className="crown-btn" style={{
            width:"100%",marginTop:4,padding:"10px",borderRadius:12,
            border:"2px solid #fecdd3",background:"#fff",color:"#ef4444",
            fontSize:11,fontFamily:"'Cinzel',serif",cursor:"pointer",letterSpacing:2,
          }}>✕  End Game</button>

        </div>
      </div>
    </>
  );
}
