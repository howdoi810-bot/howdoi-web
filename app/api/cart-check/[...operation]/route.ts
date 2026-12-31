import { timingSafeEqual } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contact, db, ensure, mode, Problem, readiness, settings, siteOrigin, throttle } from "@/lib/cart-check/config";
import { register, resendAccess, track } from "@/lib/cart-check/intake";
import { dispatch } from "@/lib/cart-check/mail";
import { maintain } from "@/lib/cart-check/maintenance";
import { dashboard, operate, upload } from "@/lib/cart-check/orders";
import { loginAdmin, logoutAdmin, verifyAdmin } from "@/lib/cart-check/providers";
import { command, intake, loginInput, resendInput, trackInput, uploadRef } from "@/lib/cart-check/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Context = { params: Promise<{ operation: string[] }> };
const cookie = "cart_admin";
const cookieOptions = () => ({
  httpOnly:true, secure:siteOrigin().startsWith("https:"), sameSite:"strict" as const,
  path:"/api/cart-check/admin"
});
const json = (body:unknown,status=200) => NextResponse.json(body, {
  status, headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex","Referrer-Policy":"no-referrer"}
});
function failure(error:unknown,admin:boolean) {
  if (error instanceof Problem) return json({error:error.message},error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    return json({error:admin?"Kiểm tra lại thông tin vừa nhập.":"Please check all fields, the product URL and consent."},400);
  }
  if (admin && (error as {code?:string})?.code === "23505") {
    return json({error:"Mã hóa đơn hoặc giao dịch đã được sử dụng."},409);
  }
  // Do not leak database details, bearer links, credentials or customer data.
  console.error("Cart Check request failed", admin ? "admin" : "service");
  return json({error:admin?"Dịch vụ tạm thời không khả dụng.":"Service temporarily unavailable. Please try again later."},503);
}
function mail(id:string|null) {
  if (id) after(async()=>{try {await dispatch(id);}catch {console.error("Cart Check mail dispatch unavailable");}});
}
async function authorize(request:NextRequest) {
  const token=request.cookies.get(cookie)?.value;
  ensure(token && await verifyAdmin(token),"Vui lòng đăng nhập lại.",401);
}
function cronAuthorized(request:NextRequest) {
  const secret=process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const actual=Buffer.from(request.headers.get("authorization") || "");
  const expected=Buffer.from("Bearer "+secret);
  return actual.length===expected.length && timingSafeEqual(actual,expected);
}

export async function GET(request:NextRequest,context:Context) {
  const path=(await context.params).operation.join("/");
  const ready=readiness();
  try {
    if (path==="config") {
      const state=ready.intakeReady ? mode(await settings(db())) : "closed";
      return json({mode:state, contact:contact()});
    }
    if (path==="admin") {
      ensure(ready.adminReady,"Chưa cấu hình tài khoản quản trị.",503);
      await authorize(request);
      return json(await dashboard());
    }
    if (path==="maintenance") {
      ensure(cronAuthorized(request),"Unauthorized",401);
      if (!ready.adminReady) return json({skipped:true});
      return json(await maintain());
    }
    return json({error:"Not found"},404);
  } catch(error) { return failure(error,path==="admin"); }
}

async function bounded(request:NextRequest,limit:number) {
  ensure(Number(request.headers.get("content-length") || 0)<=limit,"Request too large.",413);
  const reader=request.body?.getReader();
  ensure(reader,"Empty body.",400);
  const buffers:Uint8Array[]=[];
  let size=0;
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>limit) {
      await reader.cancel();
      throw new Problem(413,"Request too large.");
    }
    buffers.push(value);
  }
  return Buffer.concat(buffers,size);
}

export async function POST(request:NextRequest,context:Context) {
  const path=(await context.params).operation.join("/");
  const admin=path==="admin" || path.startsWith("admin/");
  try {
    ensure(request.headers.get("origin")===siteOrigin(),"Invalid request origin.",403);
    const ready=readiness();
    if (path==="admin/logout") {
      const token=request.cookies.get(cookie)?.value;
      if (token) await logoutAdmin(token).catch(()=>{});
      const response=json({ok:true});
      response.cookies.set(cookie,"",{...cookieOptions(),maxAge:0});
      return response;
    }
    ensure(ready.adminReady,admin?"Cấu hình quản trị chưa sẵn sàng.":"Requests are currently closed.",503);
    const ip=request.headers.get("x-vercel-forwarded-for")?.split(",")[0] ||
      request.headers.get("x-forwarded-for")?.split(",")[0] || "local";
    if (admin && path!=="admin/login") await authorize(request);
    const content=request.headers.get("content-type") || "";
    if (path==="admin/report") {
      ensure(content.startsWith("multipart/form-data;"),"Cần tệp PDF.",415);
      const raw=await bounded(request,4*1024*1024+8192);
      const form=await new Response(new Uint8Array(raw),{headers:{"content-type":content}}).formData();
      const ref=uploadRef.parse({id:form.get("id"),version:form.get("version")});
      const file=form.get("file");
      ensure(file instanceof File && file.type==="application/pdf","Cần tệp PDF.",400);
      await upload(ref,new Uint8Array(await file.arrayBuffer()));
      return json({ok:true});
    }
    ensure(content.split(";")[0]==="application/json","JSON required.",415);
    const input=JSON.parse((await bounded(request,16384)).toString("utf8"));
    if (path==="admin/login") {
      await throttle("login:"+ip,8,900);
      const {email,password,code}=loginInput.parse(input);
      await throttle("login-account:"+email,12,900);
      const auth=await loginAdmin(email,password,code).catch(()=>null);
      ensure(auth,"Email, mật khẩu hoặc mã xác thực không đúng.",401);
      const response=json({ok:true});
      response.cookies.set(cookie,auth.token,{...cookieOptions(),maxAge:auth.expiresIn});
      return response;
    }
    if (path==="admin") {
      const cmd=command.parse(input);
      const result=await operate(cmd);
      if ("id" in cmd && cmd.action!=="preview") mail(cmd.id);
      return json(result);
    }
    if (path==="requests") {
      ensure(ready.intakeReady,"Requests are currently closed.",503);
      await throttle("submit:"+ip,12,3600);
      mail(await register(intake.parse(input)));
      return json({ok:true},202);
    }
    if (path==="resend") {
      await throttle("resend:"+ip,12,3600);
      mail(await resendAccess(resendInput.parse(input)));
      return json({ok:true},202);
    }
    if (path==="track") {
      await throttle("track:"+ip,120,900);
      const result=await track(trackInput.parse(input));
      mail(result.notify);
      return json(result.body);
    }
    return json({error:"Not found"},404);
  } catch(error) {return failure(error,admin);}
}
