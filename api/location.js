// Vercel derives the country at its edge. Never return or persist IP addresses.
export default function location(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST')return res.status(405).end()
  if(req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-veyro-location']!=='allow')return res.status(403).end()
  const code=req.headers['x-vercel-ip-country']
  return res.json({country:typeof code==='string'&&/^[A-Z]{2}$/.test(code)?code:null})
}
