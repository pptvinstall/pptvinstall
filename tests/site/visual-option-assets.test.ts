import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {visualOptionDetails} from "../../client/src/components/ui/quote-tool/visualOptionDetails";

test("visual choice artwork is a small self-hosted webp with explanatory copy",()=>{
  const names=new Set(["soundbar"]);
  for(const options of Object.values(visualOptionDetails)){
    for(const detail of Object.values(options)){
      assert.ok(detail.description.trim().length>0&&detail.description.length<120);
      if(detail.image)names.add(detail.image);
    }
  }
  let total=0;
  for(const name of Array.from(names)){
    assert.match(name,/^[a-z-]+$/);
    const asset=readFileSync("client/public/images/visual-builder/"+name+".webp");
    assert.equal(asset.toString("ascii",0,4),"RIFF");
    assert.equal(asset.toString("ascii",8,12),"WEBP");
    assert.ok(asset.length<100_000,"card should stay small for mobile");
    total+=asset.length;
  }
  assert.ok(total<500_000,"keep the whole optional image set below half a MB");
});

test("wall photo visualizer uses a local object URL with cleanup, never an upload or a model call",()=>{
 const source=readFileSync("client/src/components/ui/quote-tool/LocalWallPreview.tsx","utf8");
 assert.match(source,/URL\.createObjectURL\(file\)/);
 assert.match(source,/URL\.revokeObjectURL\(url\)/);
 assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|FormData|FileReader|<form\b|sendBeacon|\.upload\b/);
 assert.match(source,/Your photo stays on this device/);
 assert.match(source,/Illustration only, not measurements/);
});