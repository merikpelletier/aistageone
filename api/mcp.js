import { createClient } from '@supabase/supabase-js';
import { dispatch, versions } from '../server/mcp/connector.js';

export const config = { maxDuration: 300 };
const origin='https://aistage.one';
const resource=origin+'/api/mcp';
const metadata=origin+'/.well-known/oauth-protected-resource/api/mcp';
const scope='openid';
const projectUrl=process.env.VITE_SUPABASE_URL;
const issuer=projectUrl?.replace(/\/$/,'')+'/auth/v1';
const clientId=process.env.AISTAGE_MCP_OAUTH_CLIENT_ID;
const enabled=process.env.AISTAGE_MCP_ENABLED==='true'&&Boolean(clientId&&projectUrl&&process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const challenge='Bearer resource_metadata="'+metadata+'", scope="'+scope+'"';
function parseClaims(token){
  try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));}catch{return null;}
}
export function validClaims(c,user,expectedClient,expectedIssuer,expectedResource,now=Math.floor(Date.now()/1000)){
  if(!c||!user||!expectedClient||c.client_id!==expectedClient||c.sub!==user.id||c.iss!==expectedIssuer||c.role!=='authenticated'||typeof c.exp!=='number'||c.exp<=now||(c.nbf!=null&&c.nbf>now))return false;
  const audiences=Array.isArray(c.aud)?c.aud:[c.aud];
  // Native Supabase tokens may use a dedicated resource claim with the standard authenticated audience.
  // Never accept a general-purpose user JWT or a token issued for a different resource.
  return audiences.includes(expectedResource)||(audiences.includes('authenticated')&&c.mcp_resource===expectedResource);
}
export async function authenticate(req){
  if(!enabled)return null;
  const match=/^Bearer ([A-Za-z0-9._-]+)$/i.exec(req.headers.authorization||'');
  if(!match)return null;
  const token=match[1];
  const db=createClient(projectUrl,process.env.VITE_SUPABASE_PUBLISHABLE_KEY,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  // Supabase Auth verifies the JWT before any decoded claims are trusted.
  const {data,error}=await db.auth.getUser(token);
  const user=data?.user;
  const claims=parseClaims(token);
  if(error||!validClaims(claims,user,clientId,issuer,resource)||claims.app_metadata?.role!=='admin'||claims.is_anonymous!==false)return null;
  if(user.app_metadata?.role!=='admin'||!user.email||user.is_anonymous)return null;
  return {db,user,projectUrl,enqueueNarration:async args=>{
    const {startJob}=await import('../server/mcp/narrationQueue.js');
    return startJob(args,token,claims.exp,user.id);
  }};
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const requestOrigin=req.headers.origin;
  if(requestOrigin&&!['https://chatgpt.com','https://chat.openai.com',origin].includes(requestOrigin))return res.status(403).json({error:'Origin not allowed'});
  const pathname=new URL(req.url||'/api/mcp',origin).pathname;
  if(req.method==='GET'&&(req.query?.metadata==='1'||pathname.startsWith('/.well-known/oauth-protected-resource'))){
    if(!projectUrl)return res.status(503).json({error:'OAuth not configured'});
    return res.status(200).json({resource,authorization_servers:[issuer],bearer_methods_supported:['header'],scopes_supported:[scope]});
  }
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).end();}
  if(req.headers['mcp-protocol-version']&&!versions.includes(req.headers['mcp-protocol-version']))return res.status(400).json({error:'Unsupported MCP protocol version'});
  if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))return res.status(415).json({error:'JSON required'});
  if(Number(req.headers['content-length']||0)>150000)return res.status(413).end();
  let message=req.body;
  try{if(typeof message==='string')message=JSON.parse(message);if(JSON.stringify(message).length>150000)return res.status(413).end();}catch{return res.status(400).json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
  if(message?.method==='tools/call'&&!enabled)return res.status(503).json({error:'MCP OAuth activation pending'});
  try{
    const response=await dispatch(message,{authenticate:()=>authenticate(req),challenge});
    if(response===null)return res.status(202).end();
    return res.status(200).json(response);
  }catch{return res.status(500).json({jsonrpc:'2.0',id:message?.id??null,error:{code:-32603,message:'Internal error'}});}
}
