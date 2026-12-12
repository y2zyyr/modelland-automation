// Configure strategyModule and model in a team file. The role goal and action allowlist
// determine which projects the planner may undertake. No interactive approval loop.
export async function decide({askModel,observation,role}) {
  if(!observation.goal)return {action:{name:'set_goal',args:{text:role.goal}}};
  if(!askModel)throw new Error('This strategy needs a configured model');
  const action=await askModel();
  if(!observation.allowedActions.includes(action?.name))return {deferMs:3000,reason:'Replan within the permitted actions'};
  if(role.previewOnly && ['demolish_building','level_ground','lay_surface'].includes(action.name))
    return {stop:'plan-incomplete'};
  return {action:role.previewOnly?{...action,autoBuild:false}:action};
}
