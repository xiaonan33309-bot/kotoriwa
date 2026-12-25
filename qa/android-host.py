# Applied to the disposable bridge-test tree only. No app packages or network traffic.
import os
from pathlib import Path
assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ['KOTORIWA_PROJECT']=='demo-kotoriwa'
assert Path.cwd().resolve()==(Path(os.environ['RUNNER_TEMP'])/'bridge-test').resolve()
p=Path('android/app/src/main/java/app/kotoriwa/preview/MainActivity.java')
src=p.read_text()
def replace(before,after):
 global src
 assert src.count(before)==1,before
 src=src.replace(before,after)
replace('private long deadline;', '''private long deadline;
    private boolean qaInBackground;
    private boolean qaWaitingResume;''')
replace('deadline = end;', '''deadline = end;
        final String probe=uri.getQueryParameter("ticket");
        if (probe==null || !probe.matches("qa[123]") || !"course.invalid".equals(uri.getHost()))
            throw new AssertionError("unexpected host");
        android.util.Log.i("KWProbe","HOST-OPEN-"+probe.substring(2));''')
replace('study.setWebViewClient(new WebViewClient() {','''study.setWebViewClient(new WebViewClient() {
            private int lessons;
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req){
                Uri u=req.getUrl();
                if (!"course.invalid".equals(u.getHost()) || !"https".equals(u.getScheme())){
                    android.util.Log.i("KWProbe","HOST-ERR-EXTERNAL");
                    return new android.webkit.WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
                }
                if(req.isForMainFrame() && "/sso/login".equals(u.getPath()))
                    android.util.Log.i("KWProbe","HOST-ISSUE-"+probe.substring(2));
                int status="qa3".equals(probe)&&req.isForMainFrame()?500:200;
                String next="/sso/login".equals(u.getPath())?"lesson":"unit";
                String html="<html><meta name='viewport' content='width=device-width'><body style='margin:0'>"
                    +"<a style='display:block;height:90vh;width:100vw' href='https://course.invalid/"+next+"'>Offline course</a></body></html>";
                return new android.webkit.WebResourceResponse("text/html","UTF-8",status,status==500?"Fixture error":"OK",
                    java.util.Collections.singletonMap("Cache-Control","no-store"),
                    new java.io.ByteArrayInputStream(html.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            }
            @Override public void onPageFinished(WebView v,String url){
                if(viewer!=sheet)return;
                if("qa2".equals(probe)){android.util.Log.i("KWProbe","HOST-DEADLINE");return;}
                if(!"qa1".equals(probe))return;
                String path=Uri.parse(url).getPath();
                if("/sso/login".equals(path))android.util.Log.i("KWProbe","HOST-TAP-1");
                else if("/lesson".equals(path)){
                    if(++lessons==1)android.util.Log.i("KWProbe","HOST-TAP-2");
                    else android.util.Log.i("KWProbe","HOST-BACK");
                } else if("/unit".equals(path))v.evaluateJavascript("location.href='https://other.invalid/'",null);
            }''')
replace('return System.currentTimeMillis() >= end || (req.isForMainFrame() && !permitted(req.getUrl()));','''boolean deny=System.currentTimeMillis() >= end || (req.isForMainFrame() && !permitted(req.getUrl()));
                if("other.invalid".equals(req.getUrl().getHost())){
                    boolean ok=deny && req.isForMainFrame() && System.currentTimeMillis()<end && webView.getUrl().endsWith("/unit");
                    android.webkit.WebBackForwardList history=webView.copyBackForwardList();
                    int idx=history.getCurrentIndex();
                    if(webView.canGoBack() && idx>0 && "/lesson".equals(Uri.parse(history.getItemAtIndex(idx-1).getUrl()).getPath()))
                        android.util.Log.i("KWProbe","HOST-READY-"+idx);
                    android.util.Log.i("KWProbe",ok?"HOST-BLOCKED":"HOST-ERR-POLICY");
                    return true; // The offline fallback never permits this navigation.
                }
                return deny;''')
replace('android.webkit.WebResourceResponse response) {','''android.webkit.WebResourceResponse response) {
                if(request.isForMainFrame() && response.getStatusCode()==500)
                    android.util.Log.i("KWProbe","HOST-500");''')
replace('viewer = null;','''viewer = null;
            final String signal="qa1".equals(probe)?"close":"qa2".equals(probe)?"expire":"error";
            if("qa2".equals(probe)&&System.currentTimeMillis()<end)android.util.Log.i("KWProbe","HOST-ERR-EARLY");
            android.util.Log.i("KWProbe","HOST-DISMISS-"+signal);
            if("expire".equals(signal)&&qaInBackground)qaWaitingResume=true;
            else if(client!=null)client.evaluateJavascript("void window.qaSignal?.('"+signal+"')",null);''')
replace('if (viewer != sheet) return;', '''if(viewer==sheet)android.util.Log.i("KWProbe", "HOST-KEY-"+study.copyBackForwardList().getCurrentIndex());
        if (viewer != sheet) return;''')
replace('client.onPause();','''qaInBackground=true;
        if(viewer!=null)android.util.Log.i("KWProbe","HOST-PAUSE");
        client.onPause();''')
replace('client.onResume();','''if(deadline>0 && System.currentTimeMillis()>=deadline)
            android.util.Log.i("KWProbe",viewer==null?"HOST-RESUME":"HOST-ERR-OPEN");
        client.onResume();
        qaInBackground=false;
        if(qaWaitingResume){qaWaitingResume=false;client.evaluateJavascript("void window.qaSignal?.('expire')",null);}''')
p.write_text(src)
phone=Path('qa/phone.py')
head=phone.read_text().split('def run(n,w,h,scale):')[0]
phone.write_text(head+'''
pid=sh('pidof',pkg)
assert pid.isdigit()
def events():
 return adb('logcat','--pid='+pid,'-d','-s','KWProbe:I')
def wait(label,timeout=70):
 start=time.monotonic()
 while time.monotonic()-start<timeout:
  log=events()
  if 'KW-BRIDGE-rejected' in log or 'HOST-ERR-' in log:break
  if label in log:return
  time.sleep(.5)
 print('QA-NATIVE HOST FAIL',label,re.findall(r'(?:HOST-|KW-FLOW-|KW-BRIDGE-)[A-Za-z0-9-]+',events())[-20:],flush=True)
 raise AssertionError(label)
for i in [1,2]:
 wait('HOST-TAP-'+str(i),32)
 time.sleep(1.5)
 w,h=map(int,re.findall(r'([0-9]+)x([0-9]+)',sh('wm','size'))[-1])
 sh('input','tap',str(w//2),str(h//2))
wait('HOST-BLOCKED',28)
wait('HOST-READY-',4)
time.sleep(1)
print('QA-NATIVE OS-05 Android 2 physical taps, path unit, canGoBack=true previous lesson, index',re.findall(r'HOST-READY-([0-9]+)',events())[-1],flush=True)
print('QA-NATIVE OS-04 Android external top-level blocked',flush=True)
sh('input','keyevent','KEYCODE_BACK')
wait('HOST-BACK',14)
assert events().count('HOST-ISSUE-1')==1
print('QA-NATIVE OS-05 Android unit to lesson, one sign-in request',flush=True)
sh('input','keyevent','KEYCODE_BACK')
wait('HOST-DISMISS-close')
assert events().count('HOST-ISSUE-1')==1
wait('HOST-DEADLINE')
sh('input','keyevent','KEYCODE_HOME')
wait('HOST-PAUSE',12)
time.sleep(10)
sh('am','start','-W','-n',pkg+'/app.kotoriwa.preview.MainActivity')
wait('HOST-RESUME')
wait('HOST-DISMISS-expire')
assert sh('pidof',pkg)==pid and events().index('HOST-PAUSE')<events().index('HOST-DISMISS-expire')
print('QA-NATIVE OS-07 Android paused and resumed after deadline, viewer closed',flush=True)
wait('HOST-500')
wait('HOST-DISMISS-error')
wait('KW-BRIDGE-yes')
log=events()
assert 'HOST-ERR-' not in log and all(log.count('HOST-ISSUE-'+str(i))==1 for i in [1,2,3])
print('QA-NATIVE OS-08 Android HTTP 500 dismissed, alert on C09, three handoffs PASS',flush=True)
''')
