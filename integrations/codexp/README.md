# CodexP 연동 090-5

Chrome 확장과 별도로 운용하는 CodexP 브리지용 변경분입니다. 프로젝트 판별, 노트북 통신 순서, 회신 상태 저장, 오류 안내를 다룹니다. RUN 상단의 모델과 속도는 프로젝트 설정과 대조하며 실행 설정을 덮어쓰지 않습니다.

## 패치 검증

신뢰할 수 있는 기존 브리지 소스 사본에서 검증합니다. 893d77b의 `routing-impact.patch`를 이미 적용했다면 첫 패치 두 줄을 건너뜁니다. 090-5 운영본에는 다시 적용하지 않습니다.

```sh
# 이 디렉터리에서 시작
patch_dir="$PWD"
cd /path/to/bridge-copy
git apply --check "$patch_dir/routing-impact.patch"
git apply "$patch_dir/routing-impact.patch"
# 기존 소스의 홈 경로가 현재 HOME과 같을 때 사용
sed "s|@HOME@|$HOME|g" "$patch_dir/direct-090-5.patch.in" > direct.patch
git apply --unidiff-zero --check direct.patch
git apply --unidiff-zero direct.patch
git apply "$patch_dir/run-routing.patch"
node --check bridge.mjs
node "$patch_dir/routing-impact.test.cjs" bridge.mjs
node "$patch_dir/direct090.test.cjs" bridge.mjs
python3 "$patch_dir/../../tools/sync-direct.py" --bridge bridge.mjs
```

SSH 연결 정보가 들어 있는 문맥 한 곳을 제외해 두 번째 패치에 `--unidiff-zero` 옵션이 필요합니다. 적용 결과를 검토하세요. 테스트는 브리지 함수만 읽어 모의 통신을 사용합니다.

## 재시작 도구

`restart-controller.py`는 Linux에서 기존 감시 프로세스가 관리하는 컨트롤러를 한 번 재시작하는 운영 도구입니다. 인수 순서는 컨트롤러 PID, 감시 프로세스 PID, 마지막 보고 완료 작업 ID, 설치된 bridge.mjs의 SHA-256입니다. 대기열과 회신 상태, 실행 파일 및 프로세스를 확인하고 조건이 맞으면 SIGTERM을 보냅니다. 테스트나 확장 설치 과정에서는 실행하지 않습니다.

## RUN 프로젝트 선택

RUN 전체에서 대소문자 구분 없이 등록명을 검색합니다. 같은 이름이 반복돼도 한 번만 셉니다. 참고 문구와 예시를 포함해 서로 다른 등록명이 나오면 접수를 보류하고 텔레그램으로 안내합니다. 등록명이 없으면 기존 별칭과 작업 경로를 확인하고, 단서가 없으면 같은 대화의 이전 프로젝트를 사용합니다. 이력도 없으면 프로젝트를 지정해 달라고 안내합니다.
