import type {PredicatePackage} from '../predicates'

// Only the isolated E02 test build substitutes this module for the production assembly.
export const trustedPredicates: readonly PredicatePackage[] = [{
  id:'E02TestPredicate',version:2,description:'测试用速度上限',source:'fixture',license:'LicenseRef-Workshop-Internal',
  requires:['still@1'],conflicts:['orbit@1'],states:['velocity','alive'],
  parameters:{limit:{type:'number',unit:'m/s',min:0,max:1},requireAlive:{type:'boolean',default:true}},
  evaluate(state,params){
    return (!params.requireAlive||state.alive===true) && Math.hypot(...state.velocity!)<=Number(params.limit)
  }
}]
