import email.parser
import hashlib
import json
import pathlib
import re
import socket
import ssl
import subprocess
import tempfile
from urllib.parse import quote

domain = 'book.lexianghui.com.cn'
ip = '124.222.36.80'
version = 'b571cc1614ed8ad230d0506c830f7e40e3600cff'
paths = {'/': 'index.html', '/2027/': '2027/index.html'}
tree = subprocess.check_output(['git', 'ls-tree', '-rz', version, '--', 'index.html', '2027']).split(b'\0')
blobs = {}
for item in filter(None, tree):
    info, name = item.split(b'\t', 1)
    blobs[name.decode('utf-8')] = info.split()[2].decode('ascii')
for p in ['2027/js/app.js', '2027/data/catalog.json', '2027/data/card-previews.json']:
    paths['/' + p] = p
for pattern, count in [('2027/assets/card-previews/*.webp',6), ('2027/assets/products/*.webp',6), ('2027/assets/editorial/*.webp',6), ('2027/assets/fonts/*core*.woff2',2), ('2027/assets/art/brands/*.svg',2), ('2027/css/*.css',4)]:
    items = sorted(str(p) for p in pathlib.Path('.').glob(pattern) if str(p) in blobs)
    assert len(items)>=count, (pattern,len(items))
    for i in range(count):
        p = items[i*(len(items)-1)//max(1,count-1)]
        paths['/'+p] = p
with socket.create_connection((ip,443),timeout=12) as s:
    with ssl.create_default_context().wrap_socket(s,server_hostname=domain) as tls:
        print('origin TLS', tls.version(), 'notAfter', tls.getpeercert()['notAfter'], flush=True)
def curl(path, tmp, port=443):
    scheme = 'https' if port==443 else 'http'
    raw = subprocess.check_output(['curl','--compressed','--silent','--show-error','--noproxy','*','--max-time','24','--connect-timeout','10','--resolve',f'{domain}:{port}:{ip}', '-D',str(tmp/'head'),'-o',str(tmp/'body'),'-w','%{http_code} %{remote_ip} %{ssl_verify_result}',f'{scheme}://{domain}{quote(path)}']).decode().split()
    assert raw[1:] == [ip,'0'],raw
    status,*headers=(tmp/'head').read_text(encoding='iso-8859-1').splitlines()
    return int(raw[0]),email.parser.Parser().parsestr('\n'.join(headers)),(tmp/'body').read_bytes()
failures = []
with tempfile.TemporaryDirectory() as temp:
    tmp = pathlib.Path(temp)
    status,headers,_=curl('/2027/',tmp,80)
    assert status in (301,308) and headers['Location']==f'https://{domain}/2027/'
    print('HTTP redirect',status,headers['Location'])
    for path, key in paths.items():
        status, headers, data = curl(path,tmp)
        cache=300 if key.endswith(('.json','.html')) else 2592000
        compressed = key.endswith(('.html','.css','.js','.svg','.json')) and len(data)>=1024
        seen = hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
        checks = {
            'status': status == 200,
            'local_nginx': 'nginx' in headers.get('Server','').lower() and not any(h.lower().startswith('x-github-') for h in headers.keys()),
            'sha': seen == blobs[key],
            'cache': bool(re.search(r'\bmax-age='+str(cache)+r'\b',headers.get('Cache-Control',''))),
            'robots': 'noindex' in headers.get('X-Robots-Tag','').lower(),
            'gzip': not compressed or headers.get('Content-Encoding') == 'gzip'
        }
        bad = [k for k, ok in checks.items() if not ok]
        print(status,path,'bytes='+str(len(data)),headers.get('Server'),headers.get('Cache-Control'),headers.get('Content-Encoding'), 'ok' if not bad else bad,flush=True)
        if bad: failures.append((path,bad))
    assert not failures, failures
    print('PASS',len(paths),'distinct responses, candidate bytes, local nginx, cache, gzip, noindex')