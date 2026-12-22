export type Outcome='passed'|'failed'|'pending'|'review'|'blocked'
export type Axis='technical'|'functional'|'art'|'experience'|'device'|'release'
export type Attempt={status:string,phase?:string,code?:string}
export type Picture={size:string,src:string,overlay?:string}
export type Details={
  graphics:boolean
  environment:string
  objects:{id:string,label:string,status:Outcome,detail:string}[]
  cases:{mode:string,id:string,kind:string,status:Outcome,detail:string}[]
  images:Picture[]
  issues:string[]
}
export type ReviewAction='return'|'approve'|'reopen'
export type Event={seq:number,batch:string,key:string,action:ReviewAction,note:string,time:string,proof:string}
export type BatchItem=Details & {
  index:number,key:string,volume:number,bytes:number,sha256:string
  history:Attempt[],status:string,loss:boolean,proof:string
  axes:Record<Axis,Outcome>
  decision:'pending'|'returned'|'approved'
  actions:ReviewAction[]
  events:Event[]
  previous?:{batch:string,key:string}
}
export type Batch={
  id:string,title:string,version:string,pin:string,status:string,pause?:string,
  rows:BatchItem[],problem?:string,canRun:boolean,canResume:boolean,canFeedback:boolean
}
export type DeskState={mode:'正式'|'演练',token:string,batches:Batch[],events:Event[]}
export type Change={token:string,batch:string,action:'run'|'resume'|ReviewAction,key?:string,note?:string,limit?:number}
