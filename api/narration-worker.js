import {QueueClient} from '@vercel/queue';
import {authenticate} from './mcp.js';
import {callTool} from '../server/mcp/connector.js';
import {processMessage} from '../server/mcp/narrationQueue.js';

export const config={maxDuration:300};
const queue=new QueueClient();
export default queue.handleNodeCallback(async(message,metadata)=>{
  await processMessage(message,metadata,authenticate,callTool);
},{visibilityTimeoutSeconds:300,retry:(_,meta)=>meta.deliveryCount>=3?{acknowledge:true}:{afterSeconds:10}});
