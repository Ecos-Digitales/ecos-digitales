import { contentColumns } from './normalize-content.mjs';
const tables=['authors','categories','articles','sponsors','editions','edition_articles','related_articles','redirects','site_settings','tags'];
const row=Object.fromEntries(contentColumns('categories').map(k=>[k,null]));
Object.assign(row,{id:'00000000-0000-0000-0000-000000000001',name:'Test',slug:'test',is_active:true});
if (process.argv[2] === 'fk') row.parent_id='00000000-0000-0000-0000-000000000002';
console.log(JSON.stringify({table:'categories',row}));
if (process.argv[2] === 'duplicate') console.log(JSON.stringify({table:'categories',row}));
for (const t of tables) console.log(JSON.stringify({count:t,n:t==='categories' ? (process.argv[2]==='duplicate'?2:1) : 0}));
