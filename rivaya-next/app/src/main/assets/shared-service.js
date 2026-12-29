(function(root){
  'use strict';
  const scheme='rivaya://join/';
  const isCode=value=>typeof value==='string'&&value.length===64&&/^[a-f0-9]+$/i.test(value);
  function invitationLink(token){
    if(!isCode(token))throw Error('invalid_invite');
    return scheme+token.toLowerCase();
  }
  function linkCode(url){
    if(typeof url!=='string'||url.length!==scheme.length+64||url.slice(0,scheme.length).toLowerCase()!==scheme)throw Error('invalid_invite');
    const code=url.slice(scheme.length);
    if(!isCode(code))throw Error('invalid_invite');
    return code.toLowerCase();
  }
  function invitationCode(text){
    if(typeof text!=='string'||text.length>2048)throw Error('invalid_invite');
    const value=text.trim(),codes=new Set();
    // A share message can contain the same URL and fallback code. Never pick
    // between different invitations, accept a foreign URL, or ignore URL suffixes.
    const plain=value.replace(/\S+:\/\/\S+/g,url=>{codes.add(linkCode(url));return ' '});
    for(const code of plain.match(/\b[a-f0-9]{64}\b/gi)||[])codes.add(code.toLowerCase());
    if(codes.size!==1)throw Error('invalid_invite');
    return codes.values().next().value;
  }
  class SharedGoals{
    constructor(accounts){this.accounts=accounts;this.cache=[];this.owner=null}
    async action(operation,args={}){
      const owner=this.accounts.owner;if(!owner)throw Error('authentication_required');
      const result=await this.accounts.transport.request(owner,'rpc/rivaya_shared',{operation,args});
      if(this.accounts.owner!==owner)throw Error('cancelled');
      if(operation==='list'){if(!Array.isArray(result))throw Error('invalid_response');this.cache=result;this.owner=owner}
      return result;
    }
    list(){return this.action('list')}
    create(title,name){return this.action('create',{title,name})}
    invite(goal_id){return this.action('invite',{goal_id})}
    async join(token,name){try{return await this.action('join',{token:invitationCode(token),name})}catch(e){if(e.code==='request_rejected')throw Error('invite_unavailable');throw e}}
    add(goal_id,title,assigned_to,deadline){return this.action('add_step',{goal_id,title,assigned_to,deadline})}
    complete(goal_id,step){return this.action('set_step',{goal_id,step_id:step.id,expected_revision:step.revision,done:!step.done})}
    react(goal_id,reaction){return this.action('react',{goal_id,reaction})}
    leave(goal_id){return this.action('leave',{goal_id})}
    remove(goal_id){return this.action('delete',{goal_id})}
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={SharedGoals,invitationCode,invitationLink,linkCode};root.RivayaSharedModule={SharedGoals,invitationCode,invitationLink,linkCode};
})(typeof globalThis!=='undefined'?globalThis:this);
