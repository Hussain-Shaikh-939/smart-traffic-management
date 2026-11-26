import React,{useState,useEffect} from 'react';
import './App.css';

const lanes=['North','East','South','West'],
pages=['Dashboard','Violations','Emergency','Analytics','Settings'],
icons=['â—‰','âš ','âœš','âŒ','âš™'];

const API=(import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000');

function download(name,data,type){
 const u=URL.createObjectURL(new Blob([data],{type}));
 const a=document.createElement('a');
 a.href=u;
 a.download=name;
 a.click();
 setTimeout(()=>URL.revokeObjectURL(u),1000)
}

function Card({label,value}){
 return <div className="card">
 <small>{label}</small>
 <strong>{value}</strong>
 </div>
}

function Table({heads,children}){
 return <table>
 <thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{children}</tbody>
 </table>
}

export default function App(){

 const [page,P]=useState('Dashboard'),
 [s,S]=useState(null),
 [error,E]=useState(''),
 [light,L]=useState(false),
 [clock,C]=useState(new Date()),
 [busy,B]=useState(false);

 // AI Detection
 const [ai,setAI]=useState(null);
 const [aiBusy,setAIBusy]=useState(false);
 const [aiError,setAIError]=useState('');

 async function request(path,body){
  const r=await fetch(API+path,body===undefined?{}:{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify(body)
  });
  if(!r.ok)throw Error('Server error '+r.status);
  return r.json()
 }

 async function runDetection(){
  setAIBusy(true);
  setAIError('');

  try{
   const data=await request('/detect');
   setAI(data);
  }catch(e){
   setAIError('AI detection failed: '+e.message);
  }finally{
   setAIBusy(false);
  }
 }

 useEffect(()=>{
  let alive=true;
  let running=false;

  async function poll(){
   if(running)return;
   running=true;

   try{
    const data=await request('/state');
    if(alive){S(data);E('')}
   }catch(e){
    if(alive)E('Backend offline â€” start FastAPI on port 8000.')
   }finally{
    running=false
   }
  }

  poll();
  const t=setInterval(poll,1000),
  c=setInterval(()=>C(new Date()),1000);

  return()=>{
   alive=false;
   clearInterval(t);
   clearInterval(c)
  }
 },[]);

 async function act(path,body={}){
  B(true);
  try{
   S(await request(path,body));
   E('')
  }catch(e){
   E(e.message)
  }finally{
   B(false)
  }
 }

 const v=s?.violations||[],
 em=s?.emergencies||[],
 freq={};

 v.forEach(x=>freq[x.type]=(freq[x.type]||0)+1);

 const common=Object.keys(freq)
 .sort((a,b)=>freq[b]-freq[a])[0]||'None';

 return <div className={'shell '+(light?'light':'')}>

 <aside>
  <div className="logo">ðŸš¦</div>

  {pages.map((p,i)=>
   <button key={p}
    className={page===p?'selected':''}
    onClick={()=>P(p)}>
    {icons[i]} {p}
   </button>
  )}

  <footer>
   <i className={error?'offline':''}/>
   {error?'Backend Offline':'System Active'}
  </footer>
 </aside>

 <main>

 <header>
  <b>â–¦ Smart Traffic Management System</b>
  <span>
   {clock.toLocaleString()}
   <button onClick={()=>L(!light)}
    aria-label="Toggle theme">â˜¾</button>
  </span>
 </header>

 <article>

 {error&&<p className="error">{error}</p>}

 {!s?<p>Connecting to simulation...</p>:<>

 {page==='Dashboard'&&<>

 <div className="stats">
  <Card label="Total Vehicles Passed" value={s.total}/>
  <Card label="Active Violations Today"
   value={v.filter(x=>x.status==='Pending').length}/>
  <Card label="Emergencies Handled"
   value={em.filter(x=>x.status==='Cleared').length}/>
  <Card label="Current Active Signals" value={s.active}/>
 </div>

 <div className="dashboard">

  <div className="intersection">
   <div className="road vertical"/>
   <div className="road horizontal"/>
   <div className="dash vertical"/>
   <div className="dash horizontal"/>

   {lanes.map(lane=>
    <div key={lane}
     className={'traffic '+lane.toLowerCase()}>

     {Array.from({length:6},(_,j)=>
      <i key={j}
       className={'car '+(
        s.signals[lane]==='GREEN'?'moving':'stopped'
       )}
       style={{
        '--offset':`${j*17}%`,
        '--delay':`${-j*.7}s`,
        '--duration':`${5/s.speed}s`
       }}/>
     )}
    </div>
   )}
  </div>

  <div className="signals">
   {lanes.map(lane=>
    <div className="card signal" key={lane}>
     <b>{lane}</b>

     <div className="lights">
      {['RED','YELLOW','GREEN'].map(c=>
       <i key={c}
        className={s.signals[lane]===c?c.toLowerCase():''}/>
      )}
     </div>

     <strong>
      {String(s.remaining).padStart(2,'0')}
     </strong>

     <small>Vehicles: {s.counts[lane]}</small>
    </div>
   )}
  </div>

 </div>

 {/* AI Vehicle Detection Section */}

 <div className="card" style={{marginTop:14}}>

  <div style={{
   display:'flex',
   justifyContent:'space-between',
   alignItems:'center',
   flexWrap:'wrap',
   gap:12
  }}>

   <div>
    <b>â—‰ AI Vehicle Detection</b>
    <small style={{marginTop:6}}>
     YOLOv8 Â· OpenCV Â· MongoDB
    </small>
   </div>

   <button className="action"
    disabled={aiBusy}
    onClick={runDetection}>
    {aiBusy?'Detecting vehicles...':'â–¶ Run AI Detection'}
   </button>

  </div>

  {aiError&&<p className="error"
   style={{marginTop:12}}>{aiError}</p>}

  {ai&&<>

   <small style={{marginTop:16}}>
    Total Detected Vehicles
   </small>

   <strong style={{color:'#3989ff'}}>
    {ai.total}
   </strong>

   <div className="stats" style={{marginTop:14}}>

    <Card label="ðŸš— Cars"
     value={ai.vehicles.car}/>

    <Card label="ðŸ Motorcycles"
     value={ai.vehicles.motorcycle}/>

    <Card label="ðŸšŒ Buses"
     value={ai.vehicles.bus}/>

    <Card label="ðŸšš Trucks"
     value={ai.vehicles.truck}/>

   </div>

   <small style={{color:'#22c55e'}}>
    âœ“ Detection completed â€” Results saved to MongoDB
   </small>

  </>}

  <small style={{marginTop:12}}>
   AI analysis of a sample traffic image.
   Independent of the traffic simulation.
  </small>

 </div>

 </>}

 {page==='Violations'&&<>

 <button className="action"
  onClick={()=>download(
   'violations.csv',
   [
    'Vehicle ID,Type,Time,Lane,Fine Status',
    ...v.map(x=>[
     x.vehicle,x.type,x.time,x.lane,x.status
    ].map(y=>'"'+String(y).replaceAll('"','""')+'"').join(','))
   ].join('\n'),
   'text/csv'
  )}>
  â–£ Export CSV
 </button>

 <Table heads={[
  'Vehicle ID','Type','Time','Lane','Fine Status','Action'
 ]}>

 {v.map(x=>
  <tr key={x.id}>
   <td>{x.vehicle}</td>
   <td>{x.type}</td>
   <td>{x.time}</td>
   <td>{x.lane}</td>
   <td>{x.status}</td>
   <td>
    <button className="danger"
     disabled={busy||x.status==='Paid'}
     onClick={()=>act('/resolve/'+x.id)}>
     Resolve
    </button>
   </td>
  </tr>
 )}

 </Table>
 </>}

 {page==='Emergency'&&<>

 <button className="action"
  disabled={busy||em.some(x=>x.status==='Active')}
  onClick={()=>act('/emergency')}>
  ÏŸ Simulate Emergency
 </button>

 <Table heads={['Time','Lane','Duration (s)','Status']}>

 {em.map((x,i)=>
  <tr key={i}>
   <td>{x.time}</td>
   <td>{x.lane}</td>
   <td>{x.duration}</td>
   <td>{x.status}</td>
  </tr>
 )}

 </Table>
 </>}

 {page==='Analytics'&&<>

 <div className="stats three">

  <Card label="Average Waiting Time (estimate)"
   value={s.average+' s'}/>

  <Card label="Most Violated Signal" value={common}/>

  <Card label="Simulation Speed" value={s.speed+'x'}/>

 </div>

 <div className="graph">

  <small>â” Total vehicles passed</small>

  <svg viewBox="0 0 700 300" width="100%">

   {[30,90,150,210,270].map(y=>
    <line key={y} x1="20" y1={y}
     x2="680" y2={y} stroke="#29313c"/>
   )}

   <polyline fill="none"
    stroke="#3989ff"
    strokeWidth="3"
    points={s.history.map((n,i)=>
     `${20+i*60},${270-240*n/Math.max(1,...s.history)}`
    ).join(' ')}/>

  </svg>

 </div>
 </>}

 {page==='Settings'&&

 <div className="settings">

  <div className="card">

   <label>
    Signal cycle duration (s)

    <input type="number"
     min="20" max="180" step="2"
     key={s.cycle}
     defaultValue={s.cycle}
     onBlur={e=>{
      if(e.target.value&&Number(e.target.value)!==s.cycle)
       act('/settings',{
        cycle:Number(e.target.value),
        speed:s.speed
       })
     }}/>

   </label>

  </div>

  <div className="card">

   <label>
    Simulation speed

    <select value={s.speed}
     onChange={e=>act('/settings',{
      cycle:s.cycle,
      speed:Number(e.target.value)
     })}>

     <option value="1">Normal (1x)</option>
     <option value="2">Fast (2x)</option>
     <option value="4">Very Fast (4x)</option>

    </select>

   </label>

  </div>

  <button className="danger"
   onClick={()=>{
    if(confirm('Reset all simulation data?'))
     act('/reset')
   }}>
   âŸ³ Reset All Data
  </button>

  <button className="action"
   onClick={()=>download(
    'traffic_report.json',
    JSON.stringify(s,null,2),
    'application/json'
   )}>
   â†“ Download System Report
  </button>

 </div>}

 </>}

 </article>
 </main>
 </div>
}
