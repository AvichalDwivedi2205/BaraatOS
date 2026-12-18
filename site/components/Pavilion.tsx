// An engraved chhatri and cypresses for the top of the day sheet.
function Tower({ x, y, scale }: {x:number; y:number; scale:number}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path fill="#f6e4d6" d="M-17 0Q-19-9-9-13Q-2-16 0-21Q2-16 9-13Q19-9 17 0Z"/>
    <path d="M-10 0Q-12-11 0-18Q12-11 10 0M0-25V0M-20 0H20L17 3H-17Z"/>
    <circle r="1.4" cy="-23" fill="currentColor"/>
    <path d="M-15 3V21M15 3V21M-13 3V21M13 3V21M-6 3V21M6 3V21M-17 21H17V23H-17Z"/>
    <path fill="#eed0c1" d="M-13 3H13V10Q10 3 6 10Q0 1-6 10Q-10 3-13 10Z"/>
  </g>
}
function Garden({mirror=false}:{mirror?:boolean}){
  return <g transform={mirror?'translate(230) scale(-1 1)':''}>
    <path d="M4 73H113M19 76H81M67 73V54H96V73M65 54H96M91 73V43H102"/>
    <path d="M70 72V63Q74 56 78 63V72M81 72V63Q85 56 89 63V72" fill="#f5dfce"/>
    <Tower x={79} y={39} scale={.64}/>
    {[{x:29,y:64,s:.76},{x:40,y:62,s:1.18},{x:56,y:65,s:.67}].map(({x,y,s})=>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`} stroke="#606d4c">
        <path d="M0 0C-9 1-5-14 0-28C5-14 9 1 0 0Z" fill="#d2d7b9"/>
        <path d="M0 9V-18M-3-8L0-4L4-10M-2-14L0-10L3-14"/>
      </g>)}
    <path d="M15 72q1-4 5-3q3-6 7 0q4-2 6 2q4-5 9-2q4-7 9 0q6-4 10 1q3-3 6-2" stroke="#606d4c"/>
  </g>
}
export function Pavilion(){
  return <svg className="pavilion" viewBox="0 0 230 80" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="148" cy="24" r="13" fill="#e9c285" stroke="none"/>
    <Garden/><Garden mirror/>
    <Tower x={115} y={28} scale={1}/>
    <path fill="#f4dece" d="M96 73V52H134V73H126V65Q126 61 123 61Q123 57 119 57L115 54L111 57Q107 57 107 61Q104 61 104 65V73Z"/>
    <path d="M97 48H133M99 55V70M131 55V70M102 73H128M99 76H131M115 6V1M115 1Q120 4 127 1L124 4L127 6Q120 8 115 5Z" fill="currentColor"/>
    <path d="M49 18q4-1 7 3q1-5 6-6M70 10q3 0 5 3q2-4 5-4M174 17q4-1 6 3q2-4 6-4"/>
  </svg>
}
