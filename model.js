"use strict";
const FamilyModel = (() => {
  const unique = a => [...new Set(a)];
  const id = prefix => prefix + "-" + (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now()+"-"+Math.random().toString(36).slice(2,9));
  const person = (d,pid) => d.people.find(p=>p.id===pid);
  const parents = (d,pid) => unique(d.families.filter(f=>f.children.includes(pid)).flatMap(f=>f.partners));
  const children = (d,pid) => unique(d.families.filter(f=>f.partners.includes(pid)).flatMap(f=>f.children));
  const partners = (d,pid) => unique(d.families.filter(f=>f.partners.includes(pid)).flatMap(f=>f.partners).filter(x=>x!==pid));
  function yearFromDate(value){
    const text=String(value??"").trim(),match=text.match(/(?:^|[^0-9])([1-9][0-9]{3})(?:[^0-9]|$)/);
    return match?match[1]:/^\d{1,3}$/.test(text)?text:"";
  }
  function normalize(d){
    if (!d || !Array.isArray(d.people) || !Array.isArray(d.families) || !d.people.length) throw Error("JSON must contain nonempty people and families arrays.");
    let ids = new Set(d.people.map(p=>p.id));
    if(ids.size!==d.people.length || d.people.some(p=>typeof p.id!=="string"||!p.name||!Number.isFinite(p.generation))) throw Error("People need unique IDs, names and numeric generations.");
    if(d.families.some(f=>!Array.isArray(f.partners)||!Array.isArray(f.children)||[...f.partners,...f.children].some(pid=>!ids.has(pid)))) throw Error("A family refers to an unknown person.");
    d.people.forEach((p,i)=>{p.branch=String(p.branch||"Unassigned");if(!Number.isFinite(p.order))p.order=i;
      if(d.edition!=="public"){
        p.lifeStatus=["living","deceased","unknown"].includes(p.lifeStatus)?p.lifeStatus:"unknown";
        p.publication=["private","anonymous","public"].includes(p.publication)?p.publication:"private";
        if(p.lifeStatus!=="deceased"&&p.publication==="public")p.publication="private";
      }
      p.birthDate=String(p.birthDate??p.birth??"");p.deathDate=String(p.deathDate??p.death??"");
      p.birth=yearFromDate(p.birthDate);p.death=yearFromDate(p.deathDate);
      p.baptismDate=String(p.baptismDate??"");p.baptismPlace=String(p.baptismPlace??"");p.deathPlace=String(p.deathPlace??"");p.place=String(p.place??p.birthPlace??"");
    });
    if(!ids.has(d.anchorId))d.anchorId=ids.has("p13")?"p13":d.people[0].id;
    if(!Array.isArray(d.records))d.records=[];
    if(d.records.some(r=>!r.id||!Array.isArray(r.personIds)||r.personIds.some(x=>!ids.has(x))||!Array.isArray(r.attachments)))throw Error("A source record is invalid or refers to an unknown person.");
    if(d.edition!=="public")d.records.forEach(r=>{r.publication=r.publication==="public"?"public":"private"});
    if(!Array.isArray(d.marriages))d.marriages=[];
    if(d.marriages.some(m=>!m.id||!Array.isArray(m.personIds)||!m.personIds.length||m.personIds.length>2||new Set(m.personIds).size!==m.personIds.length||m.personIds.some(x=>!ids.has(x))))throw Error("A marriage record refers to an invalid person.");
    d.schemaVersion=3;
    return d;
  }
  function networks(d){
    let adj=new Map(d.people.map(p=>[p.id,[]])),byId=new Map(d.people.map(p=>[p.id,p]));
    for(const f of d.families){let members=unique([...f.partners,...f.children]);for(let i=1;i<members.length;i++){adj.get(members[0])?.push(members[i]);adj.get(members[i])?.push(members[0]);}}
    let seen=new Set(),out=[];
    for(const p of d.people){
      if(seen.has(p.id))continue;
      let ids=[],stack=[p.id];seen.add(p.id);
      while(stack.length){let x=stack.pop();ids.push(x);for(const n of adj.get(x)||[]){if(!seen.has(n)){seen.add(n);stack.push(n)}}}
      let members=ids.map(x=>byId.get(x)),main=ids.includes(d.anchorId);
      let named=members.find(x=>x.networkLabel),rep=named||members.slice().sort((a,b)=>(a.order||0)-(b.order||0))[0];
      let name=main?(d.edition==="public"?"Main family":"My family"):named?.networkLabel||(members.length===1?rep.name:rep.name.split(/\s+/).slice(-1)[0]+" research group");
      out.push({id:main?"main":rep.id,name,main,ids:new Set(ids),members,branches:unique(members.map(x=>x.branch)),isolated:members.length===1});
    }
    return out.sort((a,b)=>Number(b.main)-Number(a.main)||a.name.localeCompare(b.name));
  }
  function descendants(d,pid){
    let seen=new Set(),stack=[pid];
    while(stack.length){for(const x of children(d,stack.pop()))if(!seen.has(x)){seen.add(x);stack.push(x)}}
    return seen;
  }
  function addLink(d,base,target,rel,source=""){
    if(!person(d,base)||!person(d,target)||base===target)throw Error("Select two different people.");
    if(!["parent","child","partner"].includes(rel))throw Error("Select a relationship.");
    const parent=rel==="parent"?target:base,child=rel==="parent"?base:target;
    if(rel==="partner"){if(partners(d,base).includes(target))throw Error("These people are already linked as partners.");}
    else{
      if(parents(d,child).includes(parent))throw Error("This parent-child link already exists.");
      if(descendants(d,child).has(parent))throw Error("This relationship would create an ancestry cycle.");
    }
    const nets=networks(d),a=nets.find(n=>n.ids.has(base)),b=nets.find(n=>n.ids.has(target));
    if(a!==b){
      const offset=person(d,base).generation+(rel==="child"?1:rel==="parent"?-1:0)-person(d,target).generation;
      b.members.forEach(p=>p.generation+=offset);
    }
    const f=rel==="partner"?{partners:[base,target],children:[]}:{partners:[parent],children:[child]};
    f.id=id("f");f.type="family";if(source)f.source=source;
    d.families.push(f);
    // Raise descendants when needed, but never invent a second parent.
    if(rel!=="partner"){
      const queue=[parent];let steps=0;
      while(queue.length&&steps++<d.people.length*d.people.length){let p=person(d,queue.shift());for(const cid of children(d,p.id)){let c=person(d,cid);if(c.generation<=p.generation){c.generation=p.generation+1;queue.push(cid)}}}
    }
    return f;
  }
  function deletePerson(d,pid,replacementAnchor=""){
    if(!person(d,pid))throw Error("This person no longer exists.");
    if(d.people.length<=1)throw Error("Add another person before deleting the last person in the archive.");
    if(d.anchorId===pid&&(!replacementAnchor||replacementAnchor===pid||!person(d,replacementAnchor)))throw Error("Choose a new main family anchor.");
    const affected=f=>f.partners.includes(pid)||f.children.includes(pid);
    const families=d.families.flatMap(f=>{
      if(!affected(f))return [f];
      const next={...f,partners:f.partners.filter(x=>x!==pid),children:f.children.filter(x=>x!==pid)};
      return next.partners.length&&(next.partners.length>1||next.children.length)?[next]:[];
    });
    const marriages=d.marriages.flatMap(m=>{
      if(!m.personIds.includes(pid))return [m];
      const personIds=m.personIds.filter(x=>x!==pid);
      return personIds.length?[{...m,personIds}]:[];
    });
    const records=d.records.map(r=>r.personIds.includes(pid)?{...r,publication:"private",personIds:r.personIds.filter(x=>x!==pid)}:r);
    const people=d.people.filter(p=>p.id!==pid);
    Object.assign(d,{people,families,marriages,records,anchorId:d.anchorId===pid?replacementAnchor:d.anchorId});
  }
  return {id,normalize,networks,addLink,deletePerson,parents,children,partners,person,yearFromDate};
})();
if(typeof module!=="undefined")module.exports=FamilyModel;
