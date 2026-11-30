// Smoke test: drive the editor through the MCP server like Claude's sub-agents would.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'node:path';
import {outDir} from './lib/client';

const c = new Client({name: 'smoke', version: '0'});
await c.connect(new StdioClientTransport({command: process.execPath, args: ['--import', 'tsx', 'mcp/index.ts'], env: process.env as Record<string, string>}));
const tools = await c.listTools();
console.log('tools:', tools.tools.map((t) => t.name).join(', '));
const call = async (name: string, args: Record<string, unknown>) => {
  const r: any = await c.callTool({name, arguments: args});
  const parts = r.content.map((x: any) => (x.type === 'image' ? `[image ${x.mimeType} ${Math.round(x.data.length * 0.75 / 1024)}KB]` : x.text.slice(0, 160)));
  console.log(`${name}${r.isError ? ' ERROR' : ''}:`, parts.join(' | '));
  return r;
};
await call('capabilities', {});
await call('studio_overview', {});
const sheet = await call('view_sheet', {count: 8, agent: 'qa'});
await Promise.all([
  call('edit', {agent: 'zoom', ops: [{type: 'add_zoom', start: 8, end: 11, x: 0.7, y: 0.6, scale: 1.8}]}),
  call('edit', {agent: 'brand', ops: [{type: 'add_overlay', overlay: {type: 'title', start: 0, end: 2, text: 'অধ্যায় ১: ভূমিকা', subtitle: 'Part 1', animation: 'pop'}}]}),
  call('edit', {agent: 'color', ops: [{type: 'set_color', patch: {contrast: 1.1, vignette: 0.3}}]}),
  call('announce', {agent: 'subs', text: 'checking caption spelling', time: 1, lane: 'caption'}),
]);
const frame = await call('view_frame', {time: 9, agent: 'qa'});
await call('import_srt', {srt: '1\n00:00:01,000 --> 00:00:02,000\nsmoke test caption\n'});
await call('transcribe', {}); // without a Whisper engine: a one-line error that points at import_srt
await call('create_clip', {start: 2, end: 9, name: 'Test reel'});
const fs = await import('node:fs');
const out = outDir();
if (sheet.content[0]?.data) fs.writeFileSync(path.join(out, 'mcp-sheet.jpg'), Buffer.from(sheet.content[0].data, 'base64'));
if (frame.content[0]?.data) fs.writeFileSync(path.join(out, 'mcp-frame.jpg'), Buffer.from(frame.content[0].data, 'base64'));
await c.close();
