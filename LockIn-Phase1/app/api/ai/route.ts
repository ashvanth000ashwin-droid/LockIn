import { authClient } from "../../../lib/supabase"
import { COACH_MODEL, MAX_REPLY, groqDeltas, providerMessages } from "../../../lib/groq-stream.mjs"

export const runtime = "nodejs"
export const maxDuration = 60
const privateHeaders = { "Cache-Control":"private, no-store" }
const json = (body:unknown, status=200, headers:Record<string,string>={}) =>
  Response.json(body,{status,headers:{...privateHeaders,...headers}})

function dbFailure(error:{code:string,message:string}) {
  const status:Record<string,number> = { LK404:404, LK409:409, LK429:429, LK430:429, P0001:400, "22P02":400 }
  const code=status[error.code]??503
  const message=code===503 ? "AI Coach storage is unavailable. Check that the AI migration is applied." :
    error.code==="22P02" ? "Invalid conversation or history cursor." : error.message
  return json({error:message},code,error.code==="LK429"?{"Retry-After":"60"}:{})
}

export async function POST(request:Request) {
  const origin = new URL(request.url)
  origin.host=request.headers.get("host")??origin.host
  if(process.env.VERCEL==="1") origin.protocol="https:"
  if(request.headers.get("origin")!==origin.origin) return json({error:"Request origin was rejected."},403)

  const client=await authClient()
  if(!client) return json({error:"Configure Supabase to use AI Coach."},503)
  const {data:{user}}=await client.auth.getUser()
  if(!user) return json({error:"Sign in to use AI Coach."},401)

  let body
  try {
    if(Number(request.headers.get("content-length"))>12000) return json({error:"Message is too large."},413)
    const raw=await request.text()
    if(Buffer.byteLength(raw)>12000) return json({error:"Message is too large."},413)
    body=JSON.parse(raw)
    if(!body || typeof body!=="object" || Array.isArray(body)) throw Error()
  } catch { return json({error:"Invalid AI request."},400) }

  const {action,conversation,content}=body
  if(["list","create","messages","rename","delete"].includes(action)) {
    const {data,error}=await client.rpc("lockin_ai_action",{action,payload:{conversation,title:body.title,before:body.before}})
    return error ? dbFailure(error) : json(data)
  }
  if(action!=="send") return json({error:"Unsupported AI request."},400)
  if(typeof content!=="string" || !content.trim() || content.length>2000 || typeof conversation!=="string")
    return json({error:"Enter a message up to 2,000 characters."},400)
  const key=process.env.GROQ_API_KEY?.trim()
  if(!key) return json({error:"AI replies are unavailable until GROQ_API_KEY is configured on the server."},503)

  const {data:turn,error}=await client.rpc("lockin_ai_action",{action:"begin",payload:{conversation,content}})
  if(error) return dbFailure(error)

  const finish=(answer:string,complete:boolean)=>client.rpc("lockin_ai_action",{action:"finish",payload:{
    conversation,reply:turn.reply,content:answer,complete
  }})
  const abort=new AbortController()
  const signal=AbortSignal.any([request.signal,abort.signal,AbortSignal.timeout(48000)])
  let upstream: Response
  try {
    const context=body.personalize===true?await client.rpc("lockin_ai_context"):null
    if(context?.error) throw Error("Study context unavailable")
    upstream=await fetch("https://api.groq.com/openai/v1/chat/completions",{
      method:"POST",signal,cache:"no-store",redirect:"error",
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({
        model:COACH_MODEL,messages:providerMessages(turn.history,content.trim(),context?.data),
        stream:true,max_completion_tokens:1250,reasoning_effort:"low",include_reasoning:false
      })
    })
  } catch {
    await finish("",false)
    return json({error:"AI Coach could not start a reply. Try again."},502)
  }
  if(!upstream.ok || !upstream.body) {
    await upstream.body?.cancel().catch(()=>{})
    await finish("",false)
    if(upstream.status===429) {
      const retry=upstream.headers.get("retry-after")
      return json({error:"Groq is rate limited. Wait before trying again."},429,{"Retry-After":retry && /^\d{1,6}$/.test(retry)?retry:"60"})
    }
    return json({error:"AI Coach provider is unavailable. Try again later."},502)
  }

  const source=upstream.body
  const encoder=new TextEncoder()
  let cancelled=false
  const stream=new ReadableStream({
    async start(controller) {
      const emit=(event:object)=>{
        if(!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event)+"\n"))
      }
      let answer=""
      let complete=false
      try {
        for await(const delta of groqDeltas(source)) {
          const chunk=delta.slice(0,MAX_REPLY-answer.length)
          answer+=chunk
          if(chunk) emit({type:"delta",content:chunk})
          if(answer.length>=MAX_REPLY) break
        }
        complete=!!answer.trim() && !cancelled
      } catch {
        complete=false
      }
      try {
        const saved=await finish(answer,complete)
        if(saved.error) emit({type:"error",error:"The reply could not be saved. Reload the chat to check its history."})
        else if(complete) emit({type:"done"})
        else emit({type:"error",error:"The reply was interrupted. You can send another message."})
      } catch {
        emit({type:"error",error:"The reply could not be saved. Reload the chat to check its history."})
      } finally {
        if(!cancelled) controller.close()
      }
    },
    cancel() { cancelled=true;abort.abort() }
  })
  return new Response(stream,{headers:{...privateHeaders,"Content-Type":"application/x-ndjson; charset=utf-8","X-Accel-Buffering":"no"}})
}
