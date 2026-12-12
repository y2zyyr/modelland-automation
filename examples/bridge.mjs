// Supply an existing role and its site in your private team file.
export function decide({role,observation}) {
  if(!observation.goal)return {action:{name:'set_goal',args:{text:role.goal}}};
  if(role.site?.blueprint!=='long_bridge')return {stop:'plan-rejected'};
  return {action:{name:'build_house',args:role.site,autoBuild:true}};
}
