import {main} from '../preopen-recovery/consumed-claim-successor-controller.mjs';
main('execute').catch(()=>{console.error('SUCCESSOR_HOLD_NEVER_REPLAY');process.exitCode=1});
