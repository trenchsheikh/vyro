import './match-globe.css'

// Illustration coordinates only. These lights never represent user locations.
const stops=[
 [491,407,765,-85], [1048,365,1284,230],
 [1410,544,1170,312], [943,590,741,380],
 [616,790,570,466], [276,553,304,299]
]

export default function MatchGlobe({stage}){
 return <div className="match-globe">
  <div className="match-earth" aria-hidden="true">
   <img src="/match-world.webp" alt="" width="1672" height="941"/>
   <svg viewBox="0 0 1672 941" fill="none">
    {stops.map(([x,y,cx,cy],i)=>{
     const [tx,ty]=stops[(i+1)%stops.length]
     const path='M'+x+' '+y+' Q'+cx+' '+cy+' '+tx+' '+ty
     return <g key={x} style={{'--step':i-6}}>
      <path className="route-line" d={path}/>
      <path className="route-tail" d={path} pathLength="1"/>
      <path className="route-light" d={path} pathLength="1"/>
      <g transform={'translate('+x+' '+y+')'}>
       <circle className="route-ring" r="20"/>
       <circle r="24" fill="#bd72ff" stroke="#f6ceff" strokeWidth="3" fillOpacity=".5"/>
       <circle className="route-node" r="12" fill="white"/>
      </g>
     </g>
    })}
   </svg>
  </div>
  <strong role="status">{stage==='talk'?'Connecting…':stage==='waiting'?'Searching…':'Your next match'}</strong>
 </div>
}
