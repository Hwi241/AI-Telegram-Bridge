# CodexP RUN 프로젝트 판별 패치

VM의 별도 CodexP 브리지에서 작업 대상이 하나로 정해진 뒤 다른 프로젝트의 설정을 비교하는 목록이 나오면 해당 목록을 작업 대상에서 제외합니다. 명시적인 프로젝트 지정과 cd 명령의 충돌 검사는 유지합니다.

이 패치는 Chrome 확장 설치 시 적용되지 않습니다. directProject61 함수가 있는 신뢰할 수 있는 브리지 소스 사본에서 다음 명령으로 검증하세요. 테스트는 브리지의 판별 함수 두 개를 읽어 실행합니다.

```sh
# 이 디렉터리에서 시작
patch_dir="$PWD"
cd /path/to/bridge-copy
git apply --check "$patch_dir/routing-impact.patch"
git apply "$patch_dir/routing-impact.patch"
node --check bridge.mjs
node "$patch_dir/routing-impact.test.cjs" bridge.mjs
```
