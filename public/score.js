'use strict';
/* Calcul des scores 7 Wonders : fonctions pures, sans DOM.
   Chargé par la page (variables globales) et par les tests Node (module.exports). */
const N=v=>{const x=Math.trunc(Number(v));return Number.isFinite(x)?x:0};
const sg=x=>(x>0?'+':'')+x;
const SQ=x=>{x=Math.min(x,6);return x*x};/* tableau officiel : 1, 4, 9, 16, 25, 36 (6 symboles identiques maximum) */
function sp(cc,tt,gg){const s=Math.min(cc,tt,gg);return{pts:SQ(cc)+SQ(tt)+SQ(gg)+7*s,cc,tt,gg,sets:s}}
function sciOpts(c,t,g,w,bn){const o=[];for(let a=0;a<=w;a++)for(let d=0;a+d<=w;d++){const e=w-a-d,r=bonusBest(c+a,t+d,g+e,Math.min(bn||0,12));o.push({a,d,e,r})}o.sort((x,y)=>y.r.pts-x.r.pts);return o}
function sciHtml(v){const c=Math.max(v.compass,0),t=Math.max(v.tablet,0),g=Math.max(v.gear,0),w=Math.max(v.wild,0),bn=Math.max(v.sciplus,0);const r=science(c,t,g,w,bn),o=sciOpts(c,t,g,w,bn);
 const row=(x)=>x.r.cc+' / '+x.r.tt+' / '+x.r.gg+' → '+SQ(x.r.cc)+' + '+SQ(x.r.tt)+' + '+SQ(x.r.gg)+' + '+x.r.sets+' × 7 = <b>'+x.r.pts+'</b>';
 let h='<details class="cd"><summary>Voir le calcul</summary><div class="cdb"><p>Départ : compas '+c+', tablettes '+t+', engrenages '+g+(w?', jokers '+w:'')+(bn?', bonus '+bn:'')+'.</p>';
 if(w||bn){h+='<p>Placements testés (compas / tablettes / engrenages) :</p><ol>'+o.slice(0,12).map((x,i)=>'<li'+(i===0?' class="best"':'')+'>'+(w?'jokers : '+x.a+' compas, '+x.d+' tablette'+(x.d>1?'s':'')+', '+x.e+' engrenage'+(x.e>1?'s':'')+' · ':'')+row(x)+(i===0?' ✔ meilleur':'')+'</li>').join('')+'</ol>'+(o.length>12?'<p>… '+(o.length-12)+' autre'+(o.length-12>1?'s':'')+' placement'+(o.length-12>1?'s':'')+' moins bon'+(o.length-12>1?'s':'')+'.</p>':'')}
 else h+='<p>'+row({r})+'</p>';
 return h+'<p class="note">Carrés : 1, 4, 9, 16, 25, 36 (6 symboles identiques au maximum) ; chaque trio de 3 symboles différents rapporte 7 points.</p></div></details>'}
function bonusBest(cc,tt,gg,k){if(k<=0)return sp(cc,tt,gg);const m=Math.max(cc,tt,gg);let b=null;
 [[1,0,0],[0,1,0],[0,0,1]].forEach((x,n)=>{if([cc,tt,gg][n]!==m)return;const r=bonusBest(cc+x[0],tt+x[1],gg+x[2],k-1);if(!b||r.pts>b.pts)b=r});return b}
function science(c,t,g,w,bn){bn=Math.min(bn||0,12);let b={pts:-1};for(let a=0;a<=w;a++)for(let d=0;a+d<=w;d++){const r=bonusBest(c+a,t+d,g+(w-a-d),bn);if(r.pts>b.pts)b=r}return b}
const FIELDS=[
['mil','Militaire','Somme des jetons','base'],['coins','Pièces','Total en main','base'],['wonder','Merveille','Points des étapes','base'],
['civil','Civil (bleu)','Total des cartes','base'],['commerce','Commerce (jaune)','Total des cartes','base'],['guild','Guildes (violet)','Total compté à la main','base'],
['compass','Compas','Nombre de symboles','sci'],['tablet','Tablette','Nombre de symboles','sci'],['gear','Engrenage','Nombre de symboles','sci'],['wild','Jokers','Symboles au choix','sci'],['sciplus','Science bonus','Armada : +1 symbole le plus fréquent (symboles copiés d’un voisin : ajoutez-les aux compas, tablettes ou engrenages)','sci'],
['leaders','Chefs','Points des chefs','leaders'],
['cities','Cartes noires','Points des cartes noires','cities'],['debt','Dettes (Cities)','Valeur totale des jetons','cities'],
['fleet','Flotte bleue','Points de la case atteinte','armada'],['naval','Conflits navals','Victoires moins défaites','armada'],['island','Cartes Île','Points des cartes Île','armada'],
['edifice','Édifice','Récompenses moins pénalités, pions et dettes','edifice'],
['adj','Ajustement libre','Autre point ou retrait','base']];
const GROUPS={base:'Jeu de base',sci:'Science',leaders:'Leaders',cities:'Cities',armada:'Armada',edifice:'Edifice'};
const STEPS=[
{k:'wonder',l:'Merveille',g:'base',f:v=>({p:v.wonder,d:'Points des étapes de Merveille : '+v.wonder})},
{k:'coins',l:'Pièces',g:'base',f:v=>{const c=Math.max(v.coins,0),p=Math.floor(c/3);return{p,d:c+' pièces ÷ 3 = '+p+' (reste '+(c-3*p)+')'}}},
{k:'mil',l:'Militaire',g:'base',f:v=>({p:v.mil,d:'Jetons de conflit : '+sg(v.mil)})},
{k:'civil',l:'Civil (bleu)',g:'base',f:v=>({p:v.civil,d:'Points des cartes bleues : '+v.civil})},
{k:'commerce',l:'Commerce (jaune)',g:'base',f:v=>({p:v.commerce,d:'Points des cartes jaunes : '+v.commerce})},
{k:'sci',l:'Science',g:'base',f:v=>{const r=science(Math.max(v.compass,0),Math.max(v.tablet,0),Math.max(v.gear,0),Math.max(v.wild,0),Math.max(v.sciplus,0));
 const d='Compas '+r.cc+'² = '+SQ(r.cc)+' · Tablette '+r.tt+'² = '+SQ(r.tt)+' · Engrenage '+r.gg+'² = '+SQ(r.gg)+' · '+r.sets+' trio'+(r.sets>1?'s':'')+' × 7 = '+7*r.sets+(v.wild?' (jokers placés au mieux)':'')+(v.sciplus?' (+'+v.sciplus+' sur le symbole le plus fréquent)':'');
 return{p:r.pts,d,x:sciHtml(v)}}},
{k:'guild',l:'Guildes (violet)',g:'base',f:v=>({p:v.guild,d:'Points des guildes : '+v.guild})},
{k:'cities',l:'Cartes noires',g:'cities',f:v=>({p:v.cities,d:'Points des cartes noires : '+v.cities})},
{k:'debt',l:'Dettes',g:'cities',f:v=>({p:-Math.abs(v.debt),d:'Jetons Dette : -'+Math.abs(v.debt)})},
{k:'leaders',l:'Chefs',g:'leaders',f:v=>({p:v.leaders,d:'Points des chefs : '+v.leaders})},
{k:'fleet',l:'Flotte bleue',g:'armada',f:v=>({p:v.fleet,d:'Points de la piste bleue : '+v.fleet})},
{k:'naval',l:'Conflits navals',g:'armada',f:v=>({p:v.naval,d:'Jetons navals : '+sg(v.naval)})},
{k:'island',l:'Cartes Île',g:'armada',f:v=>({p:v.island,d:'Points des cartes Île : '+v.island})},
{k:'edifice',l:'Édifice',g:'edifice',f:v=>({p:v.edifice,d:'Récompenses, pénalités, pions et dettes : '+sg(v.edifice)})},
{k:'adj',l:'Ajustement libre',g:'base',opt:true,f:v=>({p:v.adj,d:'Ajustement : '+sg(v.adj)})}
];

/* Étapes actives selon les extensions cochées. */
const stepsFor=exp=>STEPS.filter(s=>s.g==='base'||(exp&&exp[s.g]));
/* Valeurs saisies (chaînes) -> nombres entiers. */
function toVals(raw){const o={};FIELDS.forEach(f=>o[f[0]]=N(raw&&raw[f[0]]));return o}
/* Total des « upto » premières étapes actives (toutes par défaut). */
function totalOf(v,exp,upto){let t=0;stepsFor(exp).slice(0,upto==null?99:upto).forEach(s=>t+=s.f(v).p);return t}
/* Classement : points décroissants, puis pièces ; égalité parfaite = même rang. Entrées {i,t,c}. */
function rank(list){
 const a=list.slice().sort((x,y)=>y.t-x.t||y.c-x.c);
 a.forEach((x,k)=>{if(k>0&&x.t===a[k-1].t&&x.c===a[k-1].c)x.r=a[k-1].r;else x.r=k+1});return a;
}
if(typeof module!=='undefined'&&module.exports)module.exports={N,sg,SQ,sp,sciOpts,sciHtml,bonusBest,science,FIELDS,GROUPS,STEPS,stepsFor,toVals,totalOf,rank};
