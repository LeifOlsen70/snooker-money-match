// Shared deterministic score model. All state is scoped to one assignment.
((root)=>{
  'use strict';
  const copy=value=>JSON.parse(JSON.stringify(value));
  function initial(revision=0){return {events:[],cursor:0,revision}}
  function complete(frames,rules){
    if(rules.framesPerMatch==null)return Math.max(...frames)===rules.target;
    const total=frames[0]+frames[1],max=rules.framesPerMatch;
    return rules.bestOf===true?total<=max&&Math.max(...frames)<=Math.floor(max/2)+1&&(total===max||Math.max(...frames)>max/2):total===max;
  }
  function derive(state,rules){
    if(rules?.sport==='pool')return derivePool(state,rules);
    if(!state||!Array.isArray(state.events)||state.events.length>2000||!Number.isInteger(state.cursor)||state.cursor<0||state.cursor>state.events.length||!Number.isInteger(state.revision)||state.revision<0)throw Error('Ungültiger Tischspielstand.');
    if(rules.framesPerMatch!=null?(!Number.isInteger(rules.framesPerMatch)||rules.framesPerMatch<1):(!Number.isInteger(rules.target)||rules.target<1))throw Error('Ungültige Frameregel.');
    const value={scores:[0,0],frames:[0,0],breaks:[[],[]],complete:false,finishedAt:null};
    for(const event of state.events.slice(0,state.cursor)){
      if(!event||!Number.isFinite(event.at)||event.at<0)throw Error('Ungültige Zeitangabe.');
      if(event.type==='warningOff')continue;
      if(event.type==='manual'){
        const f=event.frames,b=event.breaks,max=rules.framesPerMatch??rules.target;
        if(!Array.isArray(f)||f.length!==2||!f.every(n=>Number.isInteger(n)&&n>=0&&n<=max)||!complete(f,rules)||(rules.framesPerMatch==null&&f[0]===f[1])||!Array.isArray(b)||b.length!==2||!b.every(list=>Array.isArray(list)&&list.every(n=>Number.isInteger(n)&&n>=20&&n<=155)))throw Error('Ungültiges manuelles Ergebnis.');
        value.frames=[...f];value.breaks=copy(b);value.scores=[0,0];value.complete=true;value.finishedAt=event.at;continue;
      }
      if(![0,1].includes(event.player)||value.complete)throw Error('Die Partie ist bereits beendet oder die Eingabe ist ungültig.');
      if(event.type==='points'){
        if(!Number.isInteger(event.value)||event.value<1||event.value>147)throw Error('Bitte 1 bis 147 Punkte eingeben.');
        value.scores[event.player]+=event.value;
        if(event.value>=20)value.breaks[event.player].push(event.value);
      }else if(event.type==='frame'){
        if(event.pendingPoints){
          const points=event.pendingPoints;
          if(![0,1].includes(points.player)||!Number.isInteger(points.value)||points.value<1||points.value>147)throw Error('Ungültige Punkte beim Frame-Abschluss.');
          value.scores[points.player]+=points.value;
          if(points.value>=20)value.breaks[points.player].push(points.value);
        }
        value.frames[event.player]++;
        value.complete=complete(value.frames,rules);
        if(value.complete)value.finishedAt=event.at;
        else value.scores=[0,0];
      }else if(event.type==='finish'){
        if(value.frames[event.player]<=value.frames[1-event.player])throw Error('Zuerst den letzten Frame-Sieger eintragen. Match-Sieger muss nach Frames führen.');
        value.complete=true;value.finishedAt=event.at;value.earlyFinished=true;
      }else throw Error('Unbekannte Punkteaktion.');
    }
    return value;
  }
  function validPoolRules(rules){
    const ids=['8','9','10','14'];
    if(rules?.bestOf!=null&&typeof rules.bestOf!=='boolean')throw Error('Ungültige Best-of-Regel.');
    if(rules?.sport!=='pool'||!Array.isArray(rules.disciplines)||!rules.disciplines.length||rules.disciplines.length>4)throw Error('Ungültige Pool-Disziplinen.');
    let previous=-1,total=0;
    for(const d of rules.disciplines){const index=ids.indexOf(d.id);if(index<=previous||!Number.isInteger(d.frames)||d.frames<1||d.frames>50||(d.id==='14'&&(!Number.isInteger(d.targetPoints)||d.targetPoints<1||d.targetPoints>9999)))throw Error('Ungültige Disziplin oder Zielpunktzahl.');previous=index;total+=d.frames;}
    if(rules.rotation!==true&&rules.framesPerMatch!==total)throw Error('Ungültige Gesamtframezahl.');
    if(rules.rotation===true&&(!Number.isInteger(rules.framesPerMatch)||rules.framesPerMatch<1||rules.framesPerMatch>49||rules.framesPerMatch%2!==1||rules.bestOf!==true))throw Error('Ungültige Best-of-Rotation.');
    return true;
  }
  function straightInitial(){return {remaining:15,run:[0,0],fouls:[0,0],active:null};}
  function flushRun(v,current,frameBreaks,p){
    const n=v.straight.run[p];
    if(n>=20){v.breaks[p].push(n);current.breaks[p].push(n);frameBreaks[p].push(n);}
    v.straight.run[p]=0;
  }
  function straightAction(v,current,frameBreaks,event){
    if(current.id!=='14')throw Error('Restkugeln nur bei 14/1.');
    const p=event.player,t=v.straight,n=event.remaining;
    if(event.action==='setup'){if(!Number.isInteger(n)||n<0||n>15)throw Error('Restkugeln: 0 bis 15.');t.remaining=n;return;}
    if(!['visit','rack','foul','breakFoul'].includes(event.action)||!Number.isInteger(n)||n<0||n>t.remaining)throw Error('Restkugeln müssen zwischen 0 und '+t.remaining+' liegen.');
    if(t.active!==null&&t.active!==p)throw Error('Bitte zuerst die laufende Serie abschließen.');
    delete t.rebreak;
    const gained=t.remaining-n;
    if(event.action==='rack'&&n>1)throw Error('Neu aufbauen erst bei 0 oder 1 Restkugel.');
    if(gained>0)t.fouls[p]=0;
    v.scores[p]+=gained;t.run[p]+=gained;t.remaining=n;t.active=p;
    if(event.action==='foul'||event.action==='breakFoul'){
      flushRun(v,current,frameBreaks,p);v.scores[p]-=event.action==='foul'?1:2;t.active=null;
      if(event.action==='foul'){
        t.fouls[p]++;
        if(t.fouls[p]>=3){
          if(event.warned===true){v.scores[p]-=15;t.fouls[p]=0;t.remaining=15;if(event.rebreak===true){t.active=p;t.rebreak=p;}}
          else t.fouls[p]=2;
        }
      }
    }else{
      t.fouls[p]=0;
      if(event.action==='rack')t.remaining=15;
      else {flushRun(v,current,frameBreaks,p);t.active=null;}
    }
  }
  function derivePool(state,rules){
    validPoolRules(rules);
    if(rules.rotation===true)return derivePoolRotation(state,rules);
    if(!state||!Array.isArray(state.events)||state.events.length>2000||!Number.isInteger(state.cursor)||state.cursor<0||state.cursor>state.events.length||!Number.isInteger(state.revision)||state.revision<0)throw Error('Ungültiger Pool-Spielstand.');
    const value={scores:[0,0],frames:[0,0],breaks:[[],[]],complete:false,finishedAt:null,disciplineIndex:0,straight:straightInitial(),
      disciplines:rules.disciplines.map(d=>({...d,frames:[0,0],breaks:[[],[]],frameHistory:[]}))};
    let frameBreaks=[[],[]];
    for(const event of state.events.slice(0,state.cursor)){
      if(!event||!Number.isFinite(event.at)||event.at<0)throw Error('Ungültige Zeitangabe.');
      if(event.type==='warningOff')continue;
      if(value.complete||![0,1].includes(event.player))throw Error('Die Partie ist beendet oder der Spieler ungültig.');
      const configured=rules.disciplines[value.disciplineIndex],current=value.disciplines[value.disciplineIndex];
      function points(player,n){
        if(configured.id!=='14'||![0,1].includes(player)||!Number.isInteger(n)||n<1||n>9999)throw Error('Punkteeingabe nur bei 14/1 endlos (1 bis 9999).');
        value.scores[player]+=n;
        if(n>=20){value.breaks[player].push(n);current.breaks[player].push(n);frameBreaks[player].push(n)}
      }
      if(event.type==='straight'){straightAction(value,current,frameBreaks,event);continue;}
      if(event.type==='frame'&&configured.id==='14'){
        if(event.straightRemaining!==undefined)straightAction(value,current,frameBreaks,{...event,action:'visit',remaining:event.straightRemaining});
        for(const p of [0,1])flushRun(value,current,frameBreaks,p);
      }
      if(event.type==='points')points(event.player,event.value);
      else if(event.type==='foul'){
        if(configured.id!=='14'||![1,15].includes(event.value))throw Error('Ungültiger Punktabzug.');
        value.scores[event.player]-=event.value;
      }else if(event.type==='frame'){
        if(event.pendingPoints)points(event.pendingPoints.player,event.pendingPoints.value);
        current.frames[event.player]++;value.frames[event.player]++;
        current.frameHistory.push({winner:event.player,scores:[...value.scores],breaks:copy(frameBreaks),at:event.at});frameBreaks=[[],[]];value.straight=straightInitial();
        if(complete(current.frames,{framesPerMatch:configured.frames,bestOf:rules.bestOf===true&&configured.id!=='14'}))value.disciplineIndex++;
        value.complete=value.disciplineIndex===rules.disciplines.length;
        if(value.complete)value.finishedAt=event.at;else value.scores=[0,0];
      }else if(event.type==='finish'){
        if(current.frames[event.player]<=current.frames[1-event.player])throw Error('Zuerst den letzten Frame-Sieger eintragen. Match-Sieger muss in dieser Disziplin nach Frames führen.');
        current.earlyFinished=true;value.earlyFinished=true;value.disciplineIndex++;frameBreaks=[[],[]];value.straight=straightInitial();
        value.complete=value.disciplineIndex===rules.disciplines.length;
        if(value.complete)value.finishedAt=event.at;else value.scores=[0,0];
      }else throw Error('Ungültige Pool-Aktion. Ergebnisse über das Zählwerk korrigieren.');
    }
    value.currentDiscipline=rules.disciplines[Math.min(value.disciplineIndex,rules.disciplines.length-1)];
    value.disciplineFrames=value.disciplines[Math.min(value.disciplineIndex,value.disciplines.length-1)].frames;
    value.targetReached=!value.complete&&value.currentDiscipline.id==='14'&&Math.max(...value.scores)>=value.currentDiscipline.targetPoints;
    return value;
  }
  function derivePoolRotation(state,rules){
    if(!state||!Array.isArray(state.events)||state.events.length>2000||!Number.isInteger(state.cursor)||state.cursor<0||state.cursor>state.events.length||!Number.isInteger(state.revision)||state.revision<0)throw Error('Ungültiger Pool-Spielstand.');
    const value={scores:[0,0],frames:[0,0],breaks:[[],[]],complete:false,finishedAt:null,disciplineIndex:0,straight:straightInitial(),
      disciplines:rules.disciplines.map(d=>({...d,frames:[0,0],breaks:[[],[]],frameHistory:[]}))};
    let frameBreaks=[[],[]];
    for(const event of state.events.slice(0,state.cursor)){
      if(!event||!Number.isFinite(event.at)||event.at<0)throw Error('Ungültige Zeitangabe.');
      if(event.type==='warningOff')continue;
      if(value.complete||![0,1].includes(event.player))throw Error('Die Partie ist beendet oder der Spieler ungültig.');
      const configured=rules.disciplines[value.disciplineIndex],current=value.disciplines[value.disciplineIndex];
      function points(player,n){
        if(configured.id!=='14'||![0,1].includes(player)||!Number.isInteger(n)||n<1||n>9999)throw Error('Punkteeingabe nur bei 14/1 endlos (1 bis 9999).');
        value.scores[player]+=n;if(n>=20){value.breaks[player].push(n);current.breaks[player].push(n);frameBreaks[player].push(n);}
      }
      if(event.type==='straight'){straightAction(value,current,frameBreaks,event);continue;}
      if(event.type==='frame'&&configured.id==='14'){
        if(event.straightRemaining!==undefined)straightAction(value,current,frameBreaks,{...event,action:'visit',remaining:event.straightRemaining});
        for(const p of [0,1])flushRun(value,current,frameBreaks,p);
      }
      if(event.type==='points')points(event.player,event.value);
      else if(event.type==='foul'){if(configured.id!=='14'||![1,15].includes(event.value))throw Error('Ungültiger Punktabzug.');value.scores[event.player]-=event.value;}
      else if(event.type==='frame'){
        if(event.pendingPoints)points(event.pendingPoints.player,event.pendingPoints.value);
        current.frames[event.player]++;value.frames[event.player]++;
        current.frameHistory.push({winner:event.player,scores:[...value.scores],breaks:copy(frameBreaks),at:event.at});frameBreaks=[[],[]];value.straight=straightInitial();
        value.complete=complete(value.frames,rules);if(value.complete)value.finishedAt=event.at;
        else {value.scores=[0,0];value.disciplineIndex=(value.frames[0]+value.frames[1])%rules.disciplines.length;}
      }else if(event.type==='finish'){
        if(value.frames[event.player]<=value.frames[1-event.player])throw Error('Match-Sieger muss nach Frames führen.');
        value.complete=true;value.earlyFinished=true;value.finishedAt=event.at;
      }else throw Error('Ungültige Pool-Aktion.');
    }
    value.currentDiscipline=rules.disciplines[value.disciplineIndex];value.disciplineFrames=[...value.frames];
    value.targetReached=!value.complete&&value.currentDiscipline.id==='14'&&Math.max(...value.scores)>=value.currentDiscipline.targetPoints;
    return value;
  }
  function command(state,rules,action){
    derive(state,rules);
    const next=copy(state);
    if(action.type==='undo'){if(next.cursor<1)throw Error('Keine Eingabe zum Zurücknehmen.');next.cursor--}
    else if(action.type==='redo'){if(next.cursor>=next.events.length)throw Error('Keine Eingabe zum Wiederholen.');next.cursor++}
    else{
      if(next.cursor>=2000)throw Error('Die maximale Anzahl Eingaben dieser Partie ist erreicht.');
      next.events=next.events.slice(0,next.cursor);next.events.push(copy(action));next.cursor++;
    }
    next.revision++;
    derive(next,rules);return next;
  }
  function frameWarning(state,rules,startedAt,minutes,now=Date.now(),ended=false){
    const limit=Number(minutes)||0;
    if(ended||!Number.isFinite(startedAt)||limit<=0)return {overdue:false,startedAt:null,limit};
    const current=state??initial();
    if(derive(current,rules).complete)return {overdue:false,startedAt:null,limit};
    let start=startedAt;
    let muted=false;
    for(const event of current.events.slice(0,current.cursor)){if(event.type==='frame'||event.type==='finish'){start=event.at;muted=false}else if(event.type==='warningOff')muted=true;}
    if(muted)return {overdue:false,startedAt:null,limit};
    return {overdue:now-start>limit*60000,startedAt:start,limit};
  }
  root.SnookerTableScore=Object.freeze({initial,derive,command,complete,frameWarning,validPoolRules});
})(typeof window!=='undefined'?window:globalThis);
