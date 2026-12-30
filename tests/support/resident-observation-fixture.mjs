// Synthetic, test-only observation from the existing source-bound regression.
export const id='a'.repeat(64),image='sha256:'+'b'.repeat(64);
export const expected={image,worldId:'WORLD_POSTWAR_GCU_OPENING_20261029_V1',holderId:'HOLDER_TEST',registrationRef:'REF_TEST'};
export const event={event:'PREOPEN_SESSION_AWAITING_REGISTRATION',worldId:expected.worldId,holder:expected.holderId,registrationRef:expected.registrationRef,clockStarted:false,writerSession:{login:'world_v2_preopen_writer',effective_login:'world_v2_preopen_writer',auth:'scram-sha-256:world_v2_preopen_writer',login_oid:'123',session_pid:124,server_start:'2026-01-01 00:00:00+00',backend_start:'2026-01-01 00:00:01+00',read_only:'off'}};
export const row={id,image,state:'running'};
