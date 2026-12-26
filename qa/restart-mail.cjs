// Only the Android restart job calls this after installing the existing bridge.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.SUITE,'restart');
assert.equal(process.env.KOTORIWA_PROJECT,'demo-kotoriwa');
assert.equal(fs.realpathSync('.'),fs.realpathSync(path.join(process.env.RUNNER_TEMP,'bridge-test')));
const dir='android/app/src/main/',java=dir+'java/app/kotoriwa/preview/MainActivity.java';
const manifest=dir+'AndroidManifest.xml';
const read=f=>fs.readFileSync(f,'utf8');
function insert(text,anchor,addition){
  assert.equal(text.split(anchor).length,2,'restart probe anchor changed');
  return text.replace(anchor,()=>anchor+addition);
}
// Compare the entire URI against the independent notices setting. Keep the
// address, URI and intent out of logs, screenshots and the mock Activity.
const expected=read('src/notices/index.ts').match(/export const supportEmail\s*=\s*'([^']+)'/);
assert.ok(expected && /^[^?&#\s]+@[^?&#\s]+$/.test(expected[1]));
const hash=require('node:crypto').createHash('sha256').update('mailto:'+expected[1]+'?subject=Kotoriwa').digest('base64');
let src=read(java);
assert.ok(src.includes('startActivity(new Intent(Intent.ACTION_SENDTO, uri));'));
src=insert(src,'private WebView client;',`
    private boolean qaPending;
    @Override public void startActivity(Intent out) {
        boolean valid = false;
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(out.getDataString().getBytes(StandardCharsets.UTF_8));
            valid = !qaPending && Intent.ACTION_SENDTO.equals(out.getAction())
                && "${hash}".equals(Base64.encodeToString(digest,Base64.NO_WRAP))
                && out.getExtras()==null && out.getClipData()==null && out.getSelector()==null
                && out.getComponent()==null && out.getPackage()==null && out.getType()==null
                && out.getCategories()==null && out.getFlags()==0;
        } catch (Exception ignored) { }
        if (!valid) { android.util.Log.i("KWProbe","KW-FAIL-71-ERR"); return; }
        qaPending = true;
        android.util.Log.i("KWProbe","KW-MAIL-VERIFIED");
        startActivityForResult(new Intent(this, OfflineDraft.class), 712);
    }
    public static final class OfflineDraft extends Activity {
        @Override protected void onCreate(Bundle state) {
            super.onCreate(state);
            android.widget.TextView status = new android.widget.TextView(this);
            status.setText("Offline draft. Back to cancel.");
            setContentView(status);
            setResult(RESULT_CANCELED);
        }
        @Override public void onWindowFocusChanged(boolean focused) {
            super.onWindowFocusChanged(focused);
            if (focused) android.util.Log.i("KWProbe","KW-MAIL-FOCUSED");
        }
    }
`);
src=insert(src,'super.onActivityResult(request, result, data);',`
        if (request == 712) {
            if (!qaPending || result != RESULT_CANCELED || data != null) {
                android.util.Log.i("KWProbe","KW-FAIL-72-ERR"); return;
            }
            qaPending=false;
            client.evaluateJavascript("window.qaMailCancelled=true",null);
            android.util.Log.i("KWProbe","KW-MAIL-CANCELLED");
            return;
        }`);
src=insert(src,'String label=event.message();',`
                if (label.matches("KW-MAIL-[0-9]{1,4}-[0-9]{1,4}")) {
                    String[] parts=label.split("-");
                    int[] xy=new int[2];client.getLocationOnScreen(xy);
                    int x=xy[0]+client.getWidth()*Integer.parseInt(parts[2])/10000;
                    int y=xy[1]+client.getHeight()*Integer.parseInt(parts[3])/10000;
                    android.util.Log.i("KWProbe","KW-MAIL-TAP-"+x+"-"+y);
                }`);
const xml=read(manifest);
assert.equal(xml.split('</application>').length,2);
fs.writeFileSync(manifest,xml.replace('</application>',()=>'<activity android:name="app.kotoriwa.preview.MainActivity$OfflineDraft" android:exported="false" /></application>'));
fs.writeFileSync(java,src);
