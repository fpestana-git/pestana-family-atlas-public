"use strict";
const AncestryFan=(()=>{
  const PI=Math.PI, MAX_DEPTH=7;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function layout(d,rootId,requested="all"){
    const byId=new Map(d.people.map(p=>[p.id,p]));
    const parentMap=new Map();
    for(const f of d.families)for(const child of f.children){if(!parentMap.has(child))parentMap.set(child,new Set());for(const p of f.partners)if(byId.has(p))parentMap.get(child).add(p)}
    const parents=id=>[...(parentMap.get(id)||[])];
    // Determine depth without discarding repeated ancestors in distinct lineages.
    let frontier=new Set([rootId]),knownDepth=0;
    for(let depth=1;depth<=MAX_DEPTH+1;depth++){
      const next=new Set([...frontier].flatMap(parents).filter(x=>x!==rootId));
      if(!next.size)break;
      knownDepth=depth;frontier=next;
    }
    const limit=requested==="all"?MAX_DEPTH:Math.max(1,Math.min(MAX_DEPTH,(Number(requested)||2)-1));
    const depth=Math.max(1,Math.min(limit,knownDepth||1)),cells=[];
    let seq=0,possiblyTruncated=knownDepth>depth;
    function descend(id,level,start,end,path){
      if(level>depth)return;
      const p=byId.get(id);
      cells.push({key:seq++,id:p?.id||null,person:p||null,level,start,end});
      if(level===depth){if(p&&parents(p.id).some(pid=>!path.has(pid)))possiblyTruncated=true;return}
      let ps=p?parents(p.id).filter(pid=>!path.has(pid)):[];
      // Retain two parent slots unless more than two parents are explicitly recorded.
      const count=Math.max(2,ps.length),step=(end-start)/count,nextPath=new Set(path);
      if(p)nextPath.add(p.id);
      for(let i=0;i<count;i++)descend(ps[i]||null,level+1,start+i*step,start+(i+1)*step,nextPath);
    }
    const root=byId.get(rootId),ps=parents(rootId).filter(id=>id!==rootId),count=Math.max(2,ps.length),step=PI/count;
    for(let i=0;i<count;i++)descend(ps[i]||null,1,-PI+i*step,-PI+(i+1)*step,new Set([rootId]));
    const known=cells.filter(c=>c.person),unknown=cells.length-known.length;
    return {root,depth,cells,known,unknown,truncated:possiblyTruncated,knownDepth};
  }
  const point=(cx,cy,r,a)=>[+(cx+r*Math.cos(a)).toFixed(3),+(cy+r*Math.sin(a)).toFixed(3)];
  function path(cx,cy,inner,outer,start,end){
    const a=point(cx,cy,outer,start),b=point(cx,cy,outer,end),c=point(cx,cy,inner,end),d=point(cx,cy,inner,start),large=end-start>PI?1:0;
    return "M "+a.join(" ")+" A "+outer+" "+outer+" 0 "+large+" 1 "+b.join(" ")+" L "+c.join(" ")+" A "+inner+" "+inner+" 0 "+large+" 0 "+d.join(" ")+" Z";
  }
  function fit(text,maxChars){const a=[...String(text||"")];if(maxChars<2)return "";return a.length>maxChars?a.slice(0,maxChars-1).join("")+"…":a.join("")}
  function nameLines(name,maxChars,maxLines){
    if([...name].length<=maxChars)return [name];
    const words=name.split(/\s+/).filter(Boolean);
    if(maxLines>1&&words.length>1){
      let best=null;
      for(let i=1;i<words.length;i++){const a=words.slice(0,i).join(" "),b=words.slice(i).join(" "),score=Math.max(a.length,b.length);if(!best||score<best.score)best={a,b,score}}
      if(best&&best.score<=maxChars)return [best.a,best.b];
    }
    if(maxChars>=4)return [fit(name,maxChars)];
    return [fit(words.map(w=>w[0]).join(""),maxChars)];
  }
  function render(fan,color,years){
    if(!fan.root)return "";
    const W=980,H=590,cx=490,cy=503,inner=88,outer=445,width=(outer-inner)/fan.depth;
    let defs='<pattern id="fanUnknown" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#f2f5f2"/><path d="M-2 2L2 -2M0 8L8 0M6 10L10 6" stroke="#dce5df" stroke-width="1"/></pattern>', wedges="",texts="";
    for(const c of fan.cells){
      const r0=inner+(c.level-1)*width,r1=inner+c.level*width,r=(r0+r1)/2,mid=(c.start+c.end)/2,span=c.end-c.start,[x,y]=point(cx,cy,r,mid),a=mid*180/PI+90;
      const d=path(cx,cy,r0,r1,c.start,c.end),clip="fan-clip-"+c.key,known=!!c.person,fill=known?color(c.person.branch):"url(#fanUnknown)";
      defs+='<clipPath id="'+clip+'" clipPathUnits="userSpaceOnUse"><path d="'+d+'"/></clipPath>';
      const title=known?c.person.name+(years(c.person)?" · "+years(c.person):""):"Unknown ancestor";
      wedges+='<g '+(known?'class="node fan-person" data-person="'+esc(c.person.id)+'" tabindex="0" role="button" aria-label="'+esc(title)+'"':'class="fan-unknown"')+'><title>'+esc(title)+'</title><path class="node-bg" d="'+d+'" fill="'+fill+'" '+(known?'fill-opacity=".22"':'')+' stroke="#ffffff" stroke-width="2.4"/>';
      // Conservative tangent width + SVG clipping ensure labels never escape their wedges.
      const font=width>86?14:width>65?12.5:11.5,lineH=font+2.5;
      const maxLines=width>85?3:width>52?2:1,halfHeight=maxLines*lineH/2;
      const angleWidth=2*Math.max(1,r-halfHeight)*Math.tan(Math.min(span/2,1.45))-10;
      const radialWidth=2*Math.sqrt(Math.max(0,(r1-5)**2-(r+halfHeight)**2))-10;
      const space=Math.min(250,angleWidth,radialWidth),chars=Math.floor(space/(font*.65));
      let lines=[];
      if(known&&chars>=3){
        const date=years(c.person),canDate=!!date&&maxLines>=2&&[...date].length<=chars;
        const names=nameLines(c.person.name,chars,Math.max(1,maxLines-(canDate?1:0)));
        lines=names.map(t=>({t,weight:"700",size:font,color:"#264f43"}));
        if(canDate)lines.push({t:date,weight:"500",size:font-1.6,color:"#577367"});
      } else if(!known&&chars>=13&&c.level<=3)lines=[{t:"Unknown",weight:"500",size:font-1.1,color:"#889a90"}];
      if(lines.length){
        wedges+='<g clip-path="url(#'+clip+')" pointer-events="none"><text transform="translate('+x+' '+y+') rotate('+a.toFixed(2)+')" text-anchor="middle" dominant-baseline="middle">'+lines.map((l,i)=>'<tspan x="0" y="'+((i-(lines.length-1)/2)*lineH).toFixed(1)+'" font-size="'+l.size+'" font-weight="'+l.weight+'" fill="'+l.color+'">'+esc(l.t)+'</tspan>').join("")+'</text></g>';
      }
      wedges+="</g>";
    }
    const root=fan.root,rootName=nameLines(root.name,19,2),rootY=cy-(rootName.length-1)*10-7;
    const rootText=rootName.map((t,i)=>'<text x="'+cx+'" y="'+(rootY+i*19)+'" text-anchor="middle" dominant-baseline="middle" font-size="16" font-weight="700" fill="#285648">'+esc(t)+'</text>').join("");
    const rootDates=years(root);
    const legend='<g aria-hidden="true"><text x="34" y="46" font-size="12" font-weight="700" letter-spacing="1.25" fill="#72887a">DIRECT ANCESTRY</text><text x="34" y="65" font-size="12" fill="#748a7d">'+fan.known.length+' known ancestor slots</text><text x="946" y="46" font-size="12" text-anchor="end" font-weight="600" fill="#72887a">'+fan.depth+' ancestor '+(fan.depth===1?"generation":"generations")+'</text></g>';
    const rootCircle='<g><circle cx="'+cx+'" cy="'+cy+'" r="76" fill="#e1efe5" stroke="#9cbcaa" stroke-width="1.5"/>'+rootText+'<text x="'+cx+'" y="'+(rootY+rootName.length*19+3)+'" font-size="11.5" text-anchor="middle" fill="#648273">'+esc(rootDates&&rootDates!=="?"?rootDates:"")+'</text><text x="'+cx+'" y="'+(cy+53)+'" font-size="9" font-weight="650" letter-spacing=".35" text-anchor="middle" fill="#779384">SELECTED PERSON</text></g>';
    let bands="";
    for(let i=0;i<=fan.depth;i++){
      const r=inner+i*width,a=point(cx,cy,r,-PI),b=point(cx,cy,r,0);
      bands+='<path d="M'+a.join(" ")+' A'+r+' '+r+' 0 0 1 '+b.join(" ")+'" fill="none" stroke="#b7c9bd" stroke-width=".9" pointer-events="none"/>';
    }
    const hint=fan.truncated?'<text x="34" y="568" font-size="12" fill="#6d8978">More ancestors available: change the generation limit or select an ancestor to recenter.</text>':fan.known.length===0?'<text x="34" y="568" font-size="12" fill="#6d8978">No parents recorded for this person yet.</text>':"";
    return '<defs>'+defs+'</defs>'+legend+wedges+bands+rootCircle+hint;
  }
  return {layout,render,path};
})();
if(typeof module!=="undefined")module.exports=AncestryFan;
