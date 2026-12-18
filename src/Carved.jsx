import {useId} from 'react'

const forms={
 p:'M18 16a8 8 0 1 1 12 0Q36 20 32 23H16Q12 20 18 16Z M19 23Q20 30 15 35H33Q28 30 29 23Z',
 r:'M11 7H17V12H21V7H27V12H31V7H37V17L32 21H16L11 17Z M16 21V30L13 35H35L32 30V21Z M11 17H37M16 30H32',
 b:'M24 4C29 4 28 9 26 10C39 21 33 25 30 27H18C11 22 14 17 22 10C20 7 21 4 24 4Z M18 27L14 35H34L30 27Z M29 13L23 20 M16 24H32',
 k:'M22 4H26V8H30V11H26V16H22V11H18V8H22Z M24 17C10 7 4 19 15 28H33C44 19 38 7 24 17Z M24 17V26 M15 28V35H33V28Z M15 31H33',
 q:'M15 30L8 14L18 22L16 10L23 21L24 7L26 21L33 10L30 22L40 14L33 30Z M15 30L13 35H35L33 30Z M14 27Q24 23 34 27',
 n:'M12 35C14 28 24 26 23 18L14 24Q9 26 7 20L16 9L16 4L22 8Q38 9 37 35Z M22 8Q33 15 32 30 M16 15L18 14 M10 21L11 20'
}
export function Carved({piece}){
 const id=useId(),light=piece.color==='w'
 const stops=light?['#ddd2c2','#fffefb','#f5ecdb','#bcaf9f']:['#252737','#686979','#3a394a','#191a23']
 return <svg className={piece.color} viewBox="0 0 48 48" aria-hidden="true">
  <defs><linearGradient id={id}>{stops.map((c,i)=><stop key={i} offset={i/3} stopColor={c}/>)}</linearGradient></defs>
  <g stroke={light?'#655343':'#14121c'} strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" fill={'url(#'+id+')'}>
    <path d={forms[piece.type]}/>
    {piece.type==='q'&&[[8,13],[16,10],[24,7],[33,10],[40,13]].map(([x,y])=><circle key={x} cx={x} cy={y} r="2.5"/>)}
    <path d="M14 35H34Q38 35 37 39Q40 40 39 44H9Q8 40 11 39Q10 35 14 35Z M11 39H37"/>
  </g>
 </svg>
}
