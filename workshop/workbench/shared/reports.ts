import type {Entry,Report} from './types'

export function reportLinks(entry:Entry){
  const links=(role:string,rows:Report[])=>rows.map(({run})=>({role,run}))
  // For approved entries independent[].run binds the integration suite.
  // Only a verified receipt supplies the independent execution ID.
  return [
    ...links('作者自检',entry.selfchecks??[]),
    ...links(entry.submission?'集成复测':'作者自检',entry.author),
    ...(!entry.submission?links('独立复验',entry.independent):
      entry.qaRun?[{role:'独立复验',run:entry.qaRun}]:[])
  ]
}
