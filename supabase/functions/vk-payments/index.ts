import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import CryptoJS from "npm:crypto-js@4.2.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "https://hfjfjmkvqdqmdkcdeoxj.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VK_APP_ID = Deno.env.get("VK_APP_ID") ?? "";
const VK_LAUNCH_SECRET = Deno.env.get("VK_LAUNCH_SECRET") ?? "";
const VK_PAYMENTS_SECRET = Deno.env.get("VK_PAYMENTS_SECRET") ?? "";
const PAGE_ORIGIN = "https://ruslanbabanov888-dev.github.io";
const ALLOWED_ORIGINS = new Set([PAGE_ORIGIN, "https://vk.com", "https://m.vk.com", "https://vk.ru", "https://m.vk.ru"]);
const PRODUCTS: Record<string,{title:string;price:number}> = {
  waiting_deck: {title:"Уровень «Ожидание»",price:50},
  team_deck: {title:"Командный режим",price:50},
  secret_deck: {title:"Секретный уровень",price:50},
  family_archive: {title:"Семейный архив",price:99}
};
const json=(body:unknown,status=200,origin="")=>{
  const headers:Record<string,string>={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
  if(origin && ALLOWED_ORIGINS.has(origin)){headers["access-control-allow-origin"]=origin;headers["access-control-allow-methods"]="POST, OPTIONS";headers["access-control-allow-headers"]="content-type";headers["vary"]="Origin";}
  return new Response(JSON.stringify(body),{status,headers});
};
function safeEqual(a:string,b:string):boolean{
  const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);
  if(x.length!==y.length)return false;
  let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;
}
function encodeQueryValue(value:string):string{
  return encodeURIComponent(value).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g,"+");
}
async function verifyLaunchParams(raw:string):Promise<number|null>{
  if(!VK_APP_ID||!VK_LAUNCH_SECRET||!raw||raw.length>8192)return null;
  const p=new URLSearchParams(raw),signature=p.get("sign")??"",appId=p.get("vk_app_id")??"",userId=Number(p.get("vk_user_id")??0),ts=Number(p.get("vk_ts")??0),now=Math.floor(Date.now()/1000);
  if(!signature||appId!==VK_APP_ID||!Number.isSafeInteger(userId)||userId<=0||!Number.isInteger(ts)||ts<=0||ts>now+60||now-ts>3600)return null;
  const entries=Array.from(p.entries()).filter(([k])=>k.startsWith("vk_")).sort(([a],[b])=>a.localeCompare(b));
  if(!entries.length)return null;
  const canonical=entries.map(([k,v])=>k+"="+encodeQueryValue(v)).join("&");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(VK_LAUNCH_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(canonical)));
  let binary="";for(const b of digest)binary+=String.fromCharCode(b);
  const expected=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
  return safeEqual(expected,signature)?userId:null;
}
async function dbRpc(name:string,args:Record<string,unknown>):Promise<any>{
  if(!SERVICE_ROLE_KEY)throw new Error("database_not_configured");
  const r=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:SERVICE_ROLE_KEY,authorization:"Bearer "+SERVICE_ROLE_KEY,"content-type":"application/json"},body:JSON.stringify(args)});
  if(!r.ok)throw new Error("database_rpc_failed");
  const t=await r.text();return t.trim()?JSON.parse(t):null;
}
async function getEntitlements(userId:number):Promise<string[]>{
  if(!SERVICE_ROLE_KEY)throw new Error("database_not_configured");
  const url=SUPABASE_URL+"/rest/v1/vk_deck_entitlements?vk_user_id=eq."+encodeURIComponent(String(userId))+"&active=eq.true&select=product_id";
  const r=await fetch(url,{headers:{apikey:SERVICE_ROLE_KEY,authorization:"Bearer "+SERVICE_ROLE_KEY}});
  if(!r.ok)throw new Error("entitlements_unavailable");
  const rows=await r.json();return Array.isArray(rows)?rows.map((x:any)=>String(x.product_id)): [];
}
function verifyCallbackSignature(p:URLSearchParams):boolean{
  if(!VK_PAYMENTS_SECRET)return false;
  const supplied=p.get("sig")??"";
  if(!supplied)return false;
  const entries=Array.from(p.entries()).filter(([k])=>k!=="sig").sort(([a],[b])=>a.localeCompare(b));
  const canonical=entries.map(([k,v])=>k+"="+encodeQueryValue(v)).join("&")+VK_PAYMENTS_SECRET;
  const expected=CryptoJS.MD5(canonical).toString();
  return safeEqual(expected.toLowerCase(),supplied.toLowerCase());
}
function callbackError(code:number,msg:string,critical:boolean){return json({error_code:code,error_msg:msg,critical});}
async function handleVkCallback(p:URLSearchParams):Promise<Response>{
  if(!VK_APP_ID||!VK_PAYMENTS_SECRET||!SERVICE_ROLE_KEY)return callbackError(2,"VK payment callback is not configured",false);
  if(!verifyCallbackSignature(p))return callbackError(10,"Invalid signature",true);
  if(p.get("app_id")!==VK_APP_ID)return callbackError(11,"Invalid application ID",true);
  const type=p.get("notification_type")??"",test=type.endsWith("_test"),baseType=test?type.slice(0,-5):type;
  if(baseType==="get_item"){
    const productId=p.get("item")??"",product=PRODUCTS[productId];
    if(!product)return callbackError(20,"Product does not exist",true);
    return json({response:{title:product.title,price:product.price,item_id:productId,expiration:600}});
  }
  if(baseType!=="order_status_change")return callbackError(11,"Unsupported notification type",true);
  const productId=p.get("item_id")||p.get("item")||"",product=PRODUCTS[productId];
  const orderId=Number(p.get("order_id")??0),userId=Number(p.get("user_id")??0),price=Number(p.get("item_price")??0),status=p.get("status")??"";
  if(!product||!Number.isSafeInteger(orderId)||orderId<=0||!Number.isSafeInteger(userId)||userId<=0||price!==product.price||!["chargeable","canceled","refunded"].includes(status)){
    return callbackError(11,"Invalid order parameters",true);
  }
  try{
    const appOrderId=await dbRpc("record_vk_payment_order",{
      p_order_id:orderId,p_is_test:test,p_vk_user_id:userId,p_product_id:productId,p_price_votes:price,p_status:status
    });
    return json({response:{order_id:orderId,app_order_id:Number(appOrderId)||orderId}});
  }catch(error){
    console.error("VK order callback failed",error);
    return callbackError(2,"Temporary payment processing error",false);
  }
}
async function handleStatus(req:Request,origin:string):Promise<Response>{
  if(origin && !ALLOWED_ORIGINS.has(origin))return json({error:"origin_not_allowed"},403,origin);
  let body:Record<string,unknown>;try{body=await req.json();}catch{return json({error:"invalid_json"},400,origin);}
  if(body.action!=="status"||typeof body.launch_params!=="string")return json({error:"invalid_request"},400,origin);
  const userId=await verifyLaunchParams(body.launch_params);
  if(!userId)return json({error:"unauthorized"},401,origin);
  try{
    const entitlements=await getEntitlements(userId);
    return json({ok:true,vk_user_id:userId,entitlements},200,origin);
  }catch(error){console.error("VK entitlement lookup failed",error);return json({error:"entitlements_unavailable"},503,origin);}
}
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")??"";
  if(req.method==="OPTIONS"){
    if(!ALLOWED_ORIGINS.has(origin))return new Response(null,{status:403});
    return new Response(null,{status:204,headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"600","vary":"Origin"}});
  }
  if(req.method!=="POST")return json({error:"method_not_allowed"},405,origin);
  const contentType=(req.headers.get("content-type")??"").toLowerCase();
  if(contentType.includes("application/x-www-form-urlencoded")){
    const raw=await req.text();if(raw.length>16000)return callbackError(11,"Request too large",true);
    return await handleVkCallback(new URLSearchParams(raw));
  }
  if(contentType.includes("application/json"))return await handleStatus(req,origin);
  return json({error:"unsupported_content_type"},415,origin);
});
