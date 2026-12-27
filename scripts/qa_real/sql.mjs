import { sql } from './lib.mjs';
const filas = await sql(process.argv[2]);
console.log(JSON.stringify(filas, null, 1).slice(0, 4000));
