// A page load, hover, synthetic click or slider drag must never start playback.
export function bindMenuAudio(root,audio) {
  function play(kind) {
    audio.unlock().then(ok=>{ if (ok) audio.ui(kind); });
  }
  root.addEventListener('click',event=>{
    if (!event.isTrusted) return;
    const button=event.target.closest('button, a');
    if (!button || button.disabled || button.hasAttribute('data-action')) return;
    const name=button.dataset.testid??button.id;
    if (['start','lan-start','ready-enter','replay','resume'].includes(name)) return;
    if (/close|back-link|cancel|leave|return|confirm-keep/.test(name)) play('close');
    else play(/confirm|apply|save|equip/.test(name)?'confirm':'select');
  }, true);
  root.addEventListener('change',event=>{
    if (event.isTrusted && event.target.matches('select,input[type=checkbox],input[type=range]')) play('select');
  });
}

// Short supporting cues. These share the detail gain so nearby footfalls
// take priority over brass, scenery and score flourishes.
export function createActionAudio({time, tone, noise, mechanism, air, ring, random}) {
  let lastBrass=-Infinity, lastImpact=-Infinity, lastUi=-Infinity;
  let remaining, leading, scopedWeapon, nextAir;

  function impact(path, weapon='rifle') {
    const t=time();
    if (!Number.isFinite(t) || !path || t-lastImpact<.025) return;
    lastImpact=t;
    const {surface, distance, occluded}=path;
    const knife=weapon==='knife', pan=path.pan*.8;
    const strength=knife ? 1.2 : weapon==='sniper' ? 1.12 : 1;
    const g=strength*(pan===0 ? Math.SQRT1_2 : 1)*(occluded ? .38 : 1)/(1+distance*.23);
    const k=.91+.18*random();
    // A knife scrapes across the surface. Gunfire leaves a much shorter chip.
    if (knife) noise(t,.16*g,.116,'bandpass',870*k,1.3,pan,3810,.006);
    if (surface==='metal') {
      noise(t,.13*g,.046,'highpass',4200,.8,pan,1900,.001);
      tone(t,.045*g,.14,3210*k,2750*k,'sine',pan,.0007);
      tone(t+.003,.043*g,.115,1200*k,1195*k,'triangle',pan,.001);
    } else if (surface==='wood') {
      noise(t,.21*g,.07,'bandpass',980*k,.65,pan,360,.001);
      tone(t,.083*g,.083,410*k,193,'triangle',pan,.001);
      noise(t+.019,.11*g,.058,'bandpass',2480,2,pan,1140);
    } else if (surface==='snow' || surface==='grit' || surface==='wet') {
      const wet=surface==='wet', high=surface==='grit'?4800:wet?2800:1260;
      noise(t,.20*g,.098,'bandpass',high*k,.7,pan,550,.002);
      noise(t+.014,.11*g,.09,'bandpass',820,1.1,pan,wet?3800:high,.009);
      if (wet) tone(t+.018,.035*g,.047,880*k,2100*k,'sine',pan,.001);
    } else {
      noise(t,.19*g,.047,'bandpass',2400*k,.72,pan,930,.001);
      noise(t+.012,.12*g,.086,'highpass',3150,.8,pan,5700,.002);
      tone(t+.008,.048*g,.065,605*k,304,'triangle',pan,.001);
    }
  }

  function casing(surface, height, sniper) {
    const t=time();
    if (!Number.isFinite(t) || t-lastBrass<.21) return;
    lastBrass=t;
    // Flight from the ejection port, with the same up speed and gravity as effects.js.
    const at=t+(1.44+Math.sqrt(1.44**2+19.6*(height-.23)))/9.8;
    const pitch=(sniper?2950:3620)*(.96+.08*random());
    const hard=surface==='metal'||surface==='stone', g=hard ? .024 : .011;
    mechanism(at,'brass',hard ? .096 : .043,.42);
    noise(at,.04,.043,'bandpass',hard?3740:1650,1.1,.42,1830,.001);
    tone(at,g,.084,pitch,pitch*.94,'sine',.42,.0008);
    if (hard) tone(at+.054,g*.55,.055,pitch*1.15,pitch*1.09,'sine',.49,.001);
  }

  function scope(enter, sniper) {
    const t=time();
    if (!Number.isFinite(t)) return;
    noise(t,.102,.095,'bandpass',enter?760:1430,.92,.12,enter?2020:580,.012);
    mechanism(t+.014,enter?'lens':'lift',sniper ? .22 : .16,.12);
    if (sniper) {
      const f=enter?2050:1160;
      tone(t+.032,.034,.048,f,f*.73,'triangle',.17,.001);
      noise(t+.031,.07,.045,'bandpass',3020,1.7,.17,1710,.001);
    }
  }

  function inspectGun(weapon) {
    const t=time();
    if (!Number.isFinite(t)) return;
    const k=weapon==='sniper' ? .72 : 1;
    mechanism(t,'roll',.21,.14);
    mechanism(t+.105,weapon==='sniper'?'bolt':'latch',.14,-.1);
    noise(t,.057,.104,'bandpass',730,.84,.14,1420,.012);
    tone(t+.064,.026,.06,2180*k,1640*k,'triangle',.2,.001);
    noise(t+.114,.048,.047,'bandpass',1510*k,1.6,-.12,720,.002);
  }

  function death() {
    const t=time();
    if (!Number.isFinite(t)) return;
    noise(t+.045,.16,.24,'lowpass',1490,.7,-.12,210,.032);
    tone(t+.06,.11,.32,113,39,'sine',0,.015);
    noise(t+.205,.17,.17,'bandpass',490,.68,.2,150,.004);
    tone(t+.213,.043,.118,740,350,'triangle',.23,.002);
  }

  function ui(kind='select') {
    const t=time();
    if (!Number.isFinite(t) || t-lastUi<.052) return;
    lastUi=t;
    const close=kind==='close', f=close?440:660;
    noise(t,.048,.037,'bandpass',close?1450:2480,1.8,0,910,.001);
    tone(t,.028,.055,f*1.25,f,'sine',0,.001);
    if (kind==='confirm') tone(t+.042,.024,.12,882,880);
    if (kind==='error') tone(t+.062,.038,.14,392,294,'triangle');
  }

  function round(kind) {
    const t=time();
    if (!Number.isFinite(t)) return;
    // A D/A interval echoes the spawn cue. Short intervals while still playing.
    const notes={clock:[440,587], lead:[587,880], behind:[440,330],
      win:[294,440,587,880], end:[440,330,294]}[kind];
    const final=kind==='win'||kind==='end';
    for (const [i,hz] of notes.entries()) {
      const beat=t+i*(final ? .102 : .074);
      tone(beat,final ? .052 : .026,final ? .34 : .13,hz*1.008,hz,'sine',0,.007);
      if (final) tone(beat,.017,.19,hz*2,hz*1.996,'triangle',0,.005);
    }
  }

  function ambience(district) {
    const t=time();
    if (!Number.isFinite(t)) return;
    // Short, sparse air and structural resonances. No continuous noise bed.
    switch (district) {
      case 'harbor': air(t,.052,410,170,-.44); air(t,.015,2400,490,.32); ring(t,587,-.38); break;
      case 'cyber': air(t,.018,4420,2140,.46); air(t,.017,3100,1180,-.39); ring(t,220,.26); break;
      case 'ridge': air(t,.061,520,240,-.38); air(t,.026,880,420,.34); ring(t,392,.32); break;
      case 'ruins': air(t,.068,270,105,.38); air(t,.018,1840,670,-.49); break;
      case 'garden': air(t,.025,1550,700,-.34); ring(t,740,.43); ring(t,1109,.24); break;
      case 'arcade': air(t,.035,630,370,.22); ring(t,330,-.24); ring(t,494,.43); break;
      case 'vespera': air(t,.048,460,210,-.36); air(t,.018,1620,580,.34); ring(t,440,-.28); ring(t,659,.32); break;
    }
  }

  function startRound(district) {
    remaining=leading=scopedWeapon=undefined;
    lastBrass=lastImpact=-Infinity;
    nextAir=time()+18;
    ambience(district);
  }

  // Only transitions get a cue. A tie holds the previous lead. Entering a
  // match late must not replay an earlier clock warning or score change.
  function progress(district, seconds, rows, weapon, aim, alive) {
    const t=time();
    if (seconds<=0) return;
    const aiming=aim&&alive?weapon:null;
    if (alive && aiming!==scopedWeapon && (aiming||scopedWeapon===weapon))
      scope(Boolean(aiming),weapon==='sniper');
    scopedWeapon=aiming;
    let self=0, rival=-1;
    for (const row of rows) {
      if (row.isPlayer) self=row.kills;
      else rival=Math.max(rival,row.kills);
    }
    const first=self===rival?(leading??null):self>rival;
    if (remaining>10 && seconds<=10) round('clock');
    else if (leading!==undefined && first!==leading && alive) round(first?'lead':'behind');
    remaining=seconds;
    leading=first;
    if (!Number.isFinite(nextAir)) nextAir=t+18;
    if (Number.isFinite(t) && alive && t>=nextAir && seconds>12) {
      ambience(district);
      nextAir=t+18+random()*9;
    }
  }

  return {impact,casing,scope,inspectGun,death,ui,round,ambience,startRound,progress};
}
