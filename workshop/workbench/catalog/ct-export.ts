// The CT verifier calls this only after checking the original browser evidence.
// This is a projection, not a verifier, and never forwards raw steps or paths.
type VerifiedRow={key:string;group:string;caseId:string;mode:string;seed:number;variant:string;proof:string;result?:string;code?:string}
type Checks={expected:number;passed:number;failed:number;blocked:number;proof:string;code:string}
export function ctSummary(source:{player:string;observe:string;controlled:string},planHash:string,
  rows:readonly VerifiedRow[],contents:Record<string,string>,checks:{logic?:Checks;environment?:Checks}={}){
  if(rows.some(row=>!Object.hasOwn(contents,row.key)||!['A','B','C'].includes(row.variant)))
    throw Error('E_CT_SUMMARY 受控复演版本或轮次不符')
  return {
    schemaVersion:1,mode:'ct-browser',planHash,buildHash:source.controlled,
    playerHash:source.player,observeHash:source.observe,
    entries:Object.entries(contents).map(([key,contentHash])=>({key,contentHash,
      rows:rows.filter(row=>row.key===key).map(({group,caseId,mode,seed,variant,proof,result='通过',code=''})=>({
        group,caseId,mode,seed,pass:'ABC'.indexOf(variant)+1,result,code,proof
      }))
    })),
    ...checks
  }
}
