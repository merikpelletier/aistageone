import { createClient } from "npm:@supabase/supabase-js@2";
import { readPublication, readPublicAuthor } from "./publication.js";

Deno.serve(async (req) => {
  const headers = { "Cache-Control":"no-store", "Access-Control-Allow-Origin":"*" };
  const query = new URL(req.url).searchParams;
  const id = query.get("id");
  if (req.method !== "GET" || !id || !/^MOB-[0-9A-F]{1,64}$/.test(id))
    return new Response(null,{status:400,headers});
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    const result = query.has("author")
      ? await readPublicAuthor(db,id,query.get("author"))
      : await readPublication(db,id,query.get("metadata")==="1");
    return result ? Response.json(result,{headers}) : new Response(null,{status:404,headers});
  } catch {
    return new Response(null,{status:503,headers});
  }
});
