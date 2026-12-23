export type Result='通过'|'失败'|'未测'|'阻塞'
export type Group='current'|'history'|'lab'|'gallery'|'interaction'|'draft'
export interface Report {
  proof?:string
  reportHash?:string
  reissue?:{folder:string;reason:string;originalHash:string;originalResult:string}
  extras?:{label:string;expected:number;actual:number}[]
  run:string
  result:Result
  summary:string
  expected:number
  actual:number
  cases?:{name:string; mode:string; seed:number; result:string; detail:string; image?:string; viewport?:string}[]
}
export type Submission={
  delivery?:string
  handoff?:{
    proof:string;taskHash:string;proposalHash:string;attempt:string;changes:string
    parent:import('../../tools/handoff').ParentProof|null
    order?:import('../../tools/kit-repair').RepairOrder
    repair?:import('../../tools/kit-repair').RepairProof
  }
  id:string;source:string;dataRef:string;range:string;matrix:string;defaultKey:string;observe:string
  runs:Pick<Report,'run'|'proof'|'reportHash'|'reissue'|'result'>[]
  seal?:string;receipt?:string
  authors?:Pick<Report,'run'|'proof'|'reportHash'|'result'>[]
}
export interface Identity {
  key:string
  contentHash:string
  playerHash:string
}
export type QAInput=Identity & Report & {observeHash:string}
export interface Entry extends Identity {
  submission?:Submission
  // Display reference from the verified receipt. Its hash already binds the batch.
  qaRun?:string
  selfchecks?:Report[]
  comparison?:Identity&{id:string;title:string;siteHash:string;reviews:Review[]}
  id:string
  revision:number
  group:Group
  title:string
  goal:string
  seed:number
  coverHash:string
  observeHash:string
  summary:string
  errors:string[]
  playable:boolean
  author:Report[]
  independent:Report[]
}
export interface Change {path:string; before:string; after:string; kind:'新增'|'删除'|'修改'|'未变'}
export type Mode='演练'|'正式'
export const opinionFields=['理解目标','操作','挑战','公平','反馈','错误恢复','美术','完成体验'] as const
export type Experience={
  key:string;source:'负责人手记';device:string|null;operations:number|null;attempts:number|null
  undo:number|null;reset:number|null;seconds:number|null
  opinions:Record<typeof opinionFields[number],string|null>
}
export interface Decision {
  experience?:Experience
  h01?:{checks:string[];style:string;production:string}
  proof:string
  key:string
  batch:string
  requestId:string
  expectedSeq:number
  operator:string
  action:'退回'|'签收'
  comment:string
  viewport:string
  steps?:string
  expected?:string
  actual?:string
  evidence?:string
  owner?:string
  retest?:string
  confirmed?:boolean
}
export interface Review extends Decision,Identity {
  roles?:{selfcheck:Result|'未提供';integration:Result;independent:Result}
  submission?:Submission
  siteHash?:string
  seq:number
  time:string
  mode:Mode
  reports:string[]
  previous?:string
}
export interface Item extends Entry {
  // Attached to the local API response only, never part of a decision or archive.
  tracks?:TrackDisplay
  trackWarning?:string
  proof:string
  readonly:boolean
  archived?:Review[]
  batch:string
  status:'已退回'|'待验收'|'已签收'|'不可核验'
  reviews:Review[]
  blockers:string[]
}
export interface TrackCount {
  expected:number; passed:number; failed:number; blocked:number
  proof?:string; code?:string; image?:string
}
export interface TrackDisplay {
  digest:string; planHash:string; buildHash:string
  browser:TrackCount
  logic?:TrackCount; environment?:TrackCount
  ordinary:TrackCount; precise:TrackCount
  run?:string; issue?:string
}
export interface State {
  mode:Mode
  rehearsal?:{candidate:number;baseline:number;selected:number}
  entries:Item[]
  siteHash:string
  canShare:boolean
  warning?:string
}
