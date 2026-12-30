// Render the same compact model as the PDF/preview, with a real table layout.
// No browser screenshots, third-party assets, remote fonts or payment evidence.
const WIDTH=1080, M=42, W=WIDTH-M*2, MAX_HEIGHT=12000;
const GREEN="#16473c", INK="#182d26", MUTED="#53685e", BORDER="#d9e4de", PALE="#eaf2ed";
const MY_FONT='"Noto Sans Myanmar", "Myanmar Text", "Pyidaungsu", "Myanmar Sangam MN", sans-serif';
const LATIN_FONT='"Noto Sans", Arial, "Helvetica Neue", sans-serif';
// Some canvas/font engines do not reliably fall back from a Myanmar-only font
// for digits and ASCII. Choose script runs explicitly so dates and exact money
// stay readable. Myanmar combining characters remain in the same run.
const isMyanmar = ch => /[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]/u.test(ch);
function scriptRuns(text) {
  const runs=[];
  for(const ch of String(text)){
    const my=isMyanmar(ch);
    const last=runs.at(-1);
    if(last&&last.my===my)last.text+=ch;
    else runs.push({my,text:ch});
  }
  return runs;
}

export function renderSupplierSlipPNG(canvas,slip) {
  canvas.width=WIDTH;
  const ctx=canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const commands=[];
  const font=(size,bold=false,my=false)=>(bold?"bold ":"")+size+"px "+(my?MY_FONT:LATIN_FONT);
  function measure(value,size,bold=false){
    let width=0;
    for(const run of scriptRuns(value)){ctx.font=font(size,bold,run.my);width+=ctx.measureText(run.text).width;}
    return width;
  }
  const words=typeof Intl.Segmenter==="function"?new Intl.Segmenter(slip.language,{granularity:"word"}):null;
  const graphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter(slip.language,{granularity:"grapheme"}):null;
  const split=(segmenter,text)=>segmenter?[...segmenter.segment(text)].map(v=>v.segment):Array.from(text);
  function wrap(value,width,size,bold=false) {
    const result=[];
    for (const paragraph of String(value).split("\n")) {
      let line="";
      const tokens=words?split(words,paragraph):paragraph.split(/(\s+)/);
      for(const token of tokens){
        if (measure(line+token,size,bold)<=width){line+=token;continue;}
        if(line.trim()){result.push(line.trimEnd());line="";}
        if(measure(token,size,bold)<=width){line=token.trimStart();continue;}
        // Split overlong product names / IDs at grapheme boundaries, not bytes.
        for(const ch of split(graphemes,token)){
          if(line&&measure(line+ch,size,bold)>width){result.push(line);line="";}
          line+=ch;
        }
      }
      if (line||!paragraph) result.push(line.trimEnd());
    }
    return result.length?result:[""];
  }
  function rect(x,y,w,h,color){commands.push(c=>{c.fillStyle=color;c.fillRect(x,y,w,h);});}
  function rule(y){rect(M,y,W,2,BORDER);}
  function line(text,x,y,{size=26,bold=false,color=INK,align="left"}={}){
    commands.push(c=>{
      const width=measure(text,size,bold);
      let px=align==="right"?x-width:align==="center"?x-width/2:x;
      c.fillStyle=color;c.textAlign="left";c.textBaseline="alphabetic";
      for(const run of scriptRuns(text)){
        c.font=font(size,bold,run.my);
        c.fillText(run.text,px,y+size*1.16);
        px+=c.measureText(run.text).width;
      }
    });
  }
  function block(text,x,y,width,{size=26,bold=false,color=INK,align="left",leading=Math.ceil(size*1.65)}={}){
    const lines=wrap(text,width,size,bold);
    lines.forEach((v,i)=>line(v,align==="right"?x+width:align==="center"?x+width/2:x,y+i*leading,{size,bold,color,align}));
    return lines.length*leading;
  }
  function table(headers,rows,widths,numeric,y) {
    const pad=11;
    const renderRow=(values,header)=>{
      const size=header?24:25, leading=Math.ceil(size*1.6);
      const prepared=values.map((value,i)=>{
        const bold=header||i===values.length-1;
        const w=widths[i]-pad*2;
        // Monetary values stay on one line when possible (including exact cents).
        let f=size;
        if(numeric.includes(i)&&!header) while(f>17&&measure(value,f,bold)>w)f--;
        return {lines:wrap(value,w,f,bold),size:f,bold};
      });
      const h=Math.max(...prepared.map(v=>v.lines.length))*leading+2*pad;
      if(header)rect(M,y,W,h,PALE);
      let x=M;
      prepared.forEach((v,i)=>{
        const right=numeric.includes(i);
        v.lines.forEach((t,j)=>line(t,right?x+widths[i]-pad:x+pad,y+pad+j*leading,{size:v.size,bold:v.bold,color:header?GREEN:i===0?MUTED:INK,align:right?"right":"left"}));
        x+=widths[i];
      });
      rule(y+h);
      y+=h+2;
    };
    renderRow(headers,true);
    if(rows.length){for(const row of rows)renderRow(row,false);}
    else {const h=block(slip.empty,M,y+10,W,{size:24,color:MUTED,align:"center"});y+=h+20;rule(y);y+=2;}
    return y;
  }
  let y=40;
  rect(0,0,WIDTH,12,GREEN);
  y+=block(slip.businessName,M,y,W,{size:29,bold:true,color:GREEN});
  y+=block(slip.title,M,y,W,{size:38,bold:true})+12;
  const leftW=625,rightW=W-leftW-24;
  let yl=y,yr=y;
  yl+=block(slip.supplierLabel,M,yl,leftW,{size:23,color:MUTED});
  yl+=block(slip.supplierName,M,yl,leftW,{size:32,bold:true});
  yr+=block(slip.issuedLabel,M+leftW+24,yr,rightW,{size:23,color:MUTED,align:"right"});
  yr+=block(slip.issued,M+leftW+24,yr,rightW,{size:29,bold:true,align:"right"});
  y=Math.max(yl,yr)+7;
  y+=block(slip.datesLabel+": "+slip.dates+" · "+slip.scope,M,y,W,{size:23,color:MUTED})+12;
  rule(y); y+=26;
  function heading(title){
    const h=block(title,M,y,W-100,{size:29,bold:true,color:GREEN});
    line(slip.currency,WIDTH-M,y+3,{size:23,color:MUTED,align:"right"});
    y+=h+5;
  }
  heading(slip.purchaseTitle);
  y=table(slip.purchaseHeaders,slip.purchases,[176,286,90,202,242],[2,3,4],y)+25;
  heading(slip.transactionTitle);
  y=table(slip.transactionHeaders,slip.transactions,[224,155,380,237],[3],y)+27;
  y+=block(slip.summaryTitle,M,y,W,{size:29,bold:true,color:GREEN})+4;
  for(const [k,v] of slip.summary){
    const amountW=340;
    const lh=block(k,M,y,W-amountW-16,{size:26});
    const rh=block(v,M+W-amountW,y,amountW,{size:27,bold:true,align:"right"});
    y+=Math.max(lh,rh)+2;
  }
  y+=10;
  const labelW=510,amountW=W-labelW-36;
  const dueValue=slip.due+" "+slip.currency;
  let dueSize=39;
  while(dueSize>24&&measure(dueValue,dueSize,true)>amountW)dueSize--;
  const labelLines=wrap(slip.dueLabel,labelW,26,true), valueLines=wrap(dueValue,amountW,dueSize,true);
  const boxHeight=Math.max(labelLines.length*43,valueLines.length*Math.ceil(dueSize*1.6))+36;
  rect(M,y,W,boxHeight,GREEN);
  block(slip.dueLabel,M+18,y+(boxHeight-labelLines.length*43)/2,labelW,{size:26,bold:true,color:"#ffffff",leading:43});
  block(dueValue,M+W-amountW-18,y+(boxHeight-valueLines.length*Math.ceil(dueSize*1.6))/2,amountW,{size:dueSize,bold:true,color:"#ffffff",align:"right",leading:Math.ceil(dueSize*1.6)});
  y+=boxHeight+14;
  if(slip.currentDue){
    const h=block(slip.currentDue[0],M,y,W-350,{size:23,color:MUTED});
    const r=block(slip.currentDue[1]+" "+slip.currency,M+W-340,y,340,{size:24,bold:true,align:"right"});
    y+=Math.max(h,r)+8;
  }
  if(slip.warnings.length){
    const height=slip.warnings.reduce((sum,w)=>sum+wrap(w,W-28,23).length*38+6,0)+20;
    rect(M,y,W,height,"#fff7e8");
    let wy=y+10;
    for(const w of slip.warnings)wy+=block(w,M+14,wy,W-28,{size:23,color:"#81470b",leading:38})+6;
    y+=height+10;
  }
  y+=block(slip.note,M,y,W,{size:22,color:MUTED,align:"center"})+25;
  const height=Math.ceil(y);
  if(height>MAX_HEIGHT) throw new Error("Statement too large for PNG");
  canvas.height=height;
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,WIDTH,height);
  for(const command of commands)command(ctx);
  return canvas;
}
