import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const auth=req.headers.get("Authorization"); if(!auth)throw new Error("Brak autoryzacji.");
  const url=Deno.env.get("SUPABASE_URL")!, anon=Deno.env.get("SUPABASE_ANON_KEY")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const openai=Deno.env.get("OPENAI_API_KEY")!, model=Deno.env.get("OPENAI_MODEL")||"gpt-5-mini";
  const uc=createClient(url,anon,{global:{headers:{Authorization:auth}}}), admin=createClient(url,service);
  const {data:{user}}=await uc.auth.getUser(); if(!user)throw new Error("Nieprawidłowa sesja.");
  const {study_id,target_id}=await req.json();
  const {data:study}=await admin.from("studies").select("*").eq("id",study_id).single();
  if(!study||study.owner_uid!==user.id)throw new Error("Tylko właściciel może generować raport.");
  const [{data:people},{data:answers}]=await Promise.all([
   admin.from("participants").select("id,name").eq("study_id",study_id),
   admin.from("responses").select("respondent_id,target_id,stage,question_key,answer").eq("study_id",study_id).eq("target_id",target_id)
  ]);
  const target=people?.find((p)=>p.id===target_id); if(!target)throw new Error("Nie znaleziono osoby.");
  const grouped=(people||[]).map((p)=>({respondent:p.name,is_self_assessment:p.id===target_id,answers:(answers||[]).filter((a)=>a.respondent_id===p.id)})).filter((x)=>x.answers.length);
  const prompt=`Przygotuj rozwojowy profil osobowości 360° osoby: ${target.name}.
Masz pełne surowe odpowiedzi z trzech etapów: stwierdzenia osobowościowe, sytuacje i wybór wymuszony.
Nie ograniczaj się do średnich. Porównaj samoocenę z odpowiedziami każdej osoby, szukaj wzorców,
sprzeczności między etapami, cech widocznych tylko dla otoczenia i możliwych ślepych punktów.
Raport po polsku, naturalny i konkretny. Struktura: profil w skrócie; dominujące cechy; emocje i stres;
relacje, komunikacja i granice; decyzje i samodzielność; samoocena kontra inni; mocne strony; ryzyka i ślepe punkty;
5 praktycznych wskazówek; zastrzeżenie, że to opis rozwojowy, nie diagnoza kliniczna.
Nie diagnozuj zaburzeń i zaznacz niepewność przy niepełnych danych.
DANE: ${JSON.stringify(grouped)}`;
  const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:`Bearer ${openai}`,"Content-Type":"application/json"},body:JSON.stringify({model,input:prompt,store:false})});
  if(!r.ok)throw new Error(`OpenAI: ${r.status} ${await r.text()}`);
  const result=await r.json();
  const content=result.output_text||result.output?.flatMap((x:any)=>x.content||[]).find((x:any)=>x.type==="output_text")?.text;
  if(!content)throw new Error("Brak tekstu odpowiedzi AI.");
  const {error}=await admin.from("ai_reports").insert({study_id,target_id,content,model}); if(error)throw error;
  return new Response(JSON.stringify({content,model}),{headers:{...cors,"Content-Type":"application/json"}});
 }catch(e){return new Response(JSON.stringify({error:String(e?.message||e)}),{status:400,headers:{...cors,"Content-Type":"application/json"}})}
});
