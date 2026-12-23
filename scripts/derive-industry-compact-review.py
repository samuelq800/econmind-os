"""Offline review-only derivation. No database, network or execution."""
import argparse,hashlib,json,zipfile,os
from collections import Counter
from decimal import Decimal
from pathlib import Path
H=lambda b:hashlib.sha256(b if isinstance(b,bytes) else b.encode()).hexdigest()
C=lambda v:json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def require(ok,why):
 if not ok: raise ValueError(why)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--archive',type=Path,required=True)
parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args()
require(H(args.archive.read_bytes())=='2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72','exact archive')
with zipfile.ZipFile(args.archive) as z:
 require(z.namelist().count('child/candidate-seed.json')==1,'unique archive child')
 raw=z.read('child/candidate-seed.json')
require(H(raw)=='835f9ec096746e3bc8f8cd1a7235fc7a2af0daee06d4ceeedff1fdff99d0262f','exact raw seed')
seed=json.loads(raw); fp=seed.pop('fingerprint'); canon=C(seed).encode()
require(len(canon)==125315740 and H(canon)=='fda043f64940ef8429ac98cc04c5f803fa5e93b84475509e43e8311cf06493f4' and fp=='sha256:'+H(b'SHA-256\n'+canon),'A canonical mismatch')
op,fin=([s for s in seed['sources'] if s['sourceId']==i] for i in ['SOURCE_POSTWAR_OPERATING_V1','SOURCE_POSTWAR_FINANCIAL_V1'])
require(len(op)==len(fin)==1,'source uniqueness');op=op[0];fin=fin[0]
for s in [op,fin]:require(s['payloadHash']=='sha256:'+H('SHA-256\n{"payload":'+s['canonicalPayload']+'}'),'original source digest')
o=json.loads(op['canonicalPayload']);f=json.loads(fin['canonicalPayload']); carrier=o['carrier']; 
rd=[x for x in carrier['documents'] if x['documentId']==carrier['physicalServiceReceiptDocumentId']]
require(len(rd)==1 and H(rd[0]['bytes'])==rd[0]['sha256'],'physical receipt bytes')
receipt=json.loads(rd[0]['bytes']); require(receipt['worldId']==seed['worldId'] and receipt['seedId']==seed['seedId'],'receipt binding')
pins={'ownerOriginalSha256':'57bfdec38a9a400991cb26362a99d33d7a81c8e6258c03460185e51501fb5ac5','sourceChecksumsSha256':'88dd44478f97d2e8893a4f11b3aaf96e256bdb13248aca0d08f097fabe10d315','mappingSha256':'d2811910a9021e68fabe894504701d6dc8d88e362fc2354b0c826e3446456253'}
require(all(receipt[k]==v for k,v in pins.items()),'physical receipt pins')
mapping_raw=carrier['selectedSource']['regionMappingBytes']; mapping=json.loads(mapping_raw)
require(mapping['fullMappingSha256']==receipt['mappingSha256'],'mapping full hash')
region={x['sourceRegionId']:x for x in mapping['mappings']}
require(len(region)==len(mapping['mappings'])==122,'region uniqueness')
prefix='parent/source-package/artifacts/world-balanced-candidate-v1/'
docs={}
with zipfile.ZipFile(args.archive) as z:
 require(z.namelist().count(prefix+'CHECKSUMS.json')==1,'unique checksums file');checks=z.read(prefix+'CHECKSUMS.json');require(H(checks)==receipt['sourceChecksumsSha256'],'exact checksums'); entries=json.loads(checks)
 for k in ['facilities','recipes','production-plans','technology-proposals','license-proposals','commodity-catalog']:
  p='data/'+k+'.json';m=[x for x in entries if x['path']==p];require(z.namelist().count(prefix+p)==1,'unique document '+k);b=z.read(prefix+p)
  require(len(m)==1 and H(b)==m[0]['sha256'],'original doc '+k);docs[k]=json.loads(b)
roster={x['countryId']:x['roster'] for x in f['assembly']['countries']}; recon={x['countryId']:x for x in f['reconciliations']}
countries=['COUNTRY_'+str(i).zfill(2) for i in range(1,71)]
require(len(roster)==len(recon)==70 and set(roster)==set(recon)==set(countries),'financial 70 roster')
facilities=[x for x in docs['facilities'] if x.get('recipeId') is not None]
recipes={x['id']:x for x in docs['recipes']}; require(len(recipes)==len(docs['recipes']),'recipe uniqueness')
financial_batches=[b for b in seed['financialBatches'] if b['sourceId']==fin['sourceId']]
legs={}
for b in financial_batches:
 for l in b['legs']:
  k=l['account']['accountId'];legs.setdefault(k,[]).append((b,l))
mappings={k:[] for k in countries}; source_country={}
for x in facilities:
 m=region[x['regionId']]; cc=m['coreCountryId']; require(cc in mappings,'facility country')
 require(recipes[x['recipeId']]['commodityId']==x['commodityId'],'recipe original mismatch')
 source_country.setdefault(cc,set()).add(x['countryId'])
 mappings[cc].append(dict(facilityId=x['id'],sourceRegionId=x['regionId'],normalizedRegionId=m['normalizedRegionId'],recipeId=x['recipeId'],commodityId=x['commodityId']))
rows=[]; zero=0; pairs=0
for cc in countries:
 require(len(source_country.get(cc,set()))==1 and len(mappings[cc])>0,'country facilities')
 require(len({x['facilityId'] for x in mappings[cc]})==len(mappings[cc]),'facility uniqueness')
 rp=roster[cc]; pp=[]
 for kind,base,field,actor in [('OPERATOR_BANK_DEPOSIT','BUSINESS_DEPOSIT','businessBankDeposits','operator'),('HOUSEHOLD_BANK_DEPOSIT','HOUSEHOLD_DEPOSIT','householdBankDeposits','households')]:
  bks=[x['localBookValue'] for x in recon[cc]['denominations'] if x['field']==field];require(len(bks)==1,'book uniqueness')
  bk=bks[0];amount=Decimal(bk['amount']); cur=bk['currency']
  if amount==0:pp.append(dict(kind=kind,zeroOriginal=True,currency=cur));zero+=1;continue
  aid,lid=('ACCOUNT_'+H(C([seed['worldId'],cc,base+'_'+k,cur])).upper() for k in ['ASSET','LIABILITY'])
  claim='CLAIM_'+H(C([seed['worldId'],cc,base,cur])).upper()
  require(len(legs.get(aid,[]))==len(legs.get(lid,[]))==1,'exact deposit legs')
  ba,al=legs[aid][0];bl,ll=legs[lid][0];a,l=al['account'],ll['account']
  require(ba['batchId']==bl['batchId'] and a['accountClass']=='ASSET' and l['accountClass']=='LIABILITY' and a['ownerId']==rp[actor] and l['ownerId']==rp['bank'] and a['countryId']==l['countryId']==cc and a['claimId']==l['claimId']==claim and a['counterpartyEntityId']==rp['bank'] and l['counterpartyEntityId']==rp[actor] and a['currency']==l['currency']==cur and al['direction']=='DEBIT' and ll['direction']=='CREDIT' and al['counterpartLegId']==ll['legId'] and ll['counterpartLegId']==al['legId'] and Decimal(al['amount']['amount'])==Decimal(ll['amount']['amount'])==amount,'original account pair')
  pp.append(dict(kind=kind,zeroOriginal=False,book=bk,batchId=ba['batchId'],assetLeg=al,liabilityLeg=ll));pairs+=1
 capsule=C(dict(countryId=cc,sourceCountryId=next(iter(source_country[cc])),roster=rp,facilityMappings=sorted(mappings[cc],key=lambda x:x['facilityId']),depositPairs=pp))
 require(0<len(capsule.encode())<=48000,'bounded capsule')
 rows.append(dict(country_id=cc,capsule_text=capsule,capsule_sha256=H(capsule)))
expected=[[x['country_id'],x['capsule_sha256']] for x in rows]
man=dict(world_id=seed['worldId'],seed_id=seed['seedId'],seed_fingerprint=fp,canonical_sha256=H(canon),source_native_run_id=51081383307,source_authorization_manifest_sha256='4577973b3cfcaf9b1337a0ff935418d4aaaffbc07707fab71356d40a235c7a0f',source_release_manifest_sha256='175fb405e6c05953dae9859b301db8efa047a179c2660cf005ab5f0a984c05bd',operating_source_id=op['sourceId'],operating_source_hash=op['payloadHash'],financial_source_id=fin['sourceId'],financial_source_hash=fin['payloadHash'],physical_owner_original_sha256=receipt['ownerOriginalSha256'],source_checksums_sha256=receipt['sourceChecksumsSha256'],physical_mapping_sha256=receipt['mappingSha256'],region_mapping_sha256=H(mapping_raw),candidate_sha256=H(C(expected)),expected_rows=expected)
man['manifest_sha256']=H(C(man))
require(len(rows)==70 and len(facilities)==238 and pairs==140 and zero==0,'exact packet totals')
require(man['candidate_sha256']=='ea1e45c9053c74c399b8b43b0b921ea5a7394e545bc33e9353b9d85852b2d0b5' and man['manifest_sha256']=='0938cc9554c6fcb049e497b552362282d791b1a3b80ee308912f242a35f0e16d','expected derived digest')
out=args.output
payload=C(dict(classification='REVIEW_ONLY_NOT_EXECUTABLE',manifest=man,rows=rows)).encode()
require(H(payload)=='9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16','expected review packet digest')
fd=os.open(out,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as file:file.write(payload)
print(json.dumps(dict(countries=len(rows),distinctRows=len(set(x['country_id'] for x in rows)),facilityMappings=len(facilities),depositPairs=pairs,zeroAmounts=zero,maxCapsuleBytes=max(len(x['capsule_text'].encode()) for x in rows),regionMappingSha256=H(mapping_raw),candidateSha256=man['candidate_sha256'],manifestSha256=man['manifest_sha256'],packetSha256=H(out.read_bytes()),packetBytes=out.stat().st_size),indent=2))
