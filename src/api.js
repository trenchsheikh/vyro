import {rpc} from './config.js';
export const api=(action,payload={})=>rpc('vyro',{action,payload});
