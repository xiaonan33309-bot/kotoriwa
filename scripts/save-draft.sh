#!/usr/bin/env bash
# Store a test build in a non-published draft. Never update or publish an existing release.
set -euo pipefail
test "$GITHUB_REF" = refs/heads/main
test "$GITHUB_REPOSITORY" = xiaonan33309-bot/kotoriwa
tag=kotoriwa-1.0-6
path="repos/$GITHUB_REPOSITORY/releases"
case "$1" in
  android) file=Kotoriwa-Android-1.0-6.apk ;;
  ios) file=Kotoriwa-iOS-1.0-6-unsigned.zip ;;
  *) exit 1 ;;
esac
test -s "$file"
hash=$(shasum -a 256 "$file" | cut -d' ' -f1)
size=$(wc -c <"$file" | tr -d ' ')
test "$size" -gt 30000
# Reuse only an unpublished draft for this exact source commit, if a job is retried.
existing=$(gh api "$path?per_page=100" --jq ".[] | select(.tag_name==\"$tag\") | .id")
if [[ -z "$existing" ]];then
  test "$1" = android
  data=$(gh api -X POST "$path" -f tag_name="$tag" -f target_commitish="$GITHUB_SHA" \
    -f name='Kotoriwa 1.0 (6) · 日本区内部构建' -F draft=true \
    -f body='仅供内部核对。Android APK 使用临时签名。iOS 压缩包包含未签名的真机应用。两者均连接测试网关，未上传 Apple 或提交审核。')
else
  [[ "$existing" =~ ^[0-9]+$ ]]
  data=$(gh api "$path/$existing")
fi
check_draft() {
  jq -e --arg sha "$GITHUB_SHA" --arg tag "$tag" \
    '.draft==true and .published_at==null and .target_commitish==$sha and .tag_name==$tag' >/dev/null
}
check_draft <<< "$data"
id=$(jq -r .id <<< "$data")
[[ "$id" =~ ^[0-9]+$ ]]
if ! jq -e --arg name "$file" '.assets | any(.name==$name)' <<< "$data" >/dev/null;then
  curl --fail --silent --show-error -X POST -H "Authorization: Bearer $GH_TOKEN" \
    -H 'Content-Type: application/octet-stream' --data-binary "@$file" \
    "https://uploads.github.com/$path/$id/assets?name=$file" >/dev/null
fi
fresh=$(gh api "$path/$id")
check_draft <<< "$fresh"
asset=$(jq -e --arg name "$file" --argjson size "$size" \
  '.assets[] | select(.name==$name and .size==$size and .state=="uploaded")' <<< "$fresh")
digest=$(jq -r '.digest // empty' <<< "$asset")
if [[ -z "$digest" ]];then
  asset_id=$(jq -r .id <<< "$asset")
  digest="sha256:$(gh api "$path/assets/$asset_id" -H 'Accept: application/octet-stream' | shasum -a 256 | cut -d' ' -f1)"
fi
test "$digest" = "sha256:$hash"
echo "DRAFT_OK $id $file $size $hash"
if [[ "$1" == ios ]];then
  jq -e '.assets | any(.name=="Kotoriwa-Android-1.0-6.apk" and .state=="uploaded")' <<< "$fresh" >/dev/null
fi
jq -r '"DRAFT_URL "+.html_url+" published="+(.published_at|tostring)+" count="+(.assets|length|tostring)' <<< "$fresh"
