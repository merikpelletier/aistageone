import { publicGroup } from "./group.js";
import { createClient } from "npm:@supabase/supabase-js@2";
import { readPublication, readPublicAuthor } from "./publication.js";

Deno.serve(async (req) => {
  const headers = { "Cache-Control":"no-store", "Access-Control-Allow-Origin":"*",
    "Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type" };
  const query = new URL(req.url).searchParams;
  const id = query.get("id");
  if (req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if (!["GET","POST"].includes(req.method) || !id || !/^MOB-[0-9A-F]{1,64}$/.test(id))
    return new Response(null,{status:400,headers});
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    if (req.method==="POST") {
      if (Number(req.headers.get("content-length"))>24000) return new Response(null,{status:413,headers});
      const raw=await req.text();
      if (raw.length>24000) return new Response(null,{status:413,headers});
      const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
      const user=token ? (await db.auth.getUser(token)).data.user : null;
      if (token && !user) return new Response(null,{status:401,headers});
      const statusDb=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,
        {auth:{persistSession:false,autoRefreshToken:false}});
      const result=await publicGroup(db,id,JSON.parse(raw),user,statusDb);
      return result ? Response.json(result,{headers,status:"slowDown" in result?429:200})
        : new Response(null,{status:403,headers});
    }
    const result = query.has("author")
      ? await readPublicAuthor(db,id,query.get("author"))
      : await readPublication(db,id,query.get("metadata")==="1");
    return result ? Response.json(result,{headers}) : new Response(null,{status:404,headers});
  } catch (err) {
    if (req.method==="POST" && (err as {code?:string}).code==="PGRST205") return new Response(null,{status:404,headers});
    return new Response(null,{status:503,headers});
  }
});
