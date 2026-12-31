# AI-TG 전용 Chrome 메모리 관리

VM 사용자 타이머 `ai-tg-care.timer`가 매분 `controller.py`를 실행한다. VM과 노트북이 켜져 있고 SSH 및 사용자 서비스가 작동해야 한다. 노트북에서 기존 `ai-tg-memory.timer`가 수집한 측정값을 사용한다. 가용량은 물리 메모리의 MemAvailable 기준이다. RSS 합계는 공유 페이지를 중복 집계할 수 있다.

- 가용량 1,000MiB 미만에서 관찰한다. 700MiB 미만이 3분 이상 지속되면 전용 Chrome의 유휴 대화 탭을 하나씩 다시 로드한다. 탭을 닫지 않는다.
- 400MiB 미만이 2분 이상 지속되거나 매일 한국 시간 05시가 지나면 전용 Chrome의 메인 프로세스에만 정상 종료 신호를 보낸 뒤 같은 프로필의 직전 세션을 복원한다. 수집 사이에 100초 이상 공백이 생기면 연속 측정을 다시 시작한다.
- 실행 중인 작업, 새 RUN, 답변 생성, 입력, 첨부, 연결 불확실, 다른 사이트, 자동화 OFF 등으로 안전 확인이 안 되면 보류한다. 정기 작업은 다음 가능한 시점으로 미룬다.
- 메모리 부족에 따른 탭 갱신은 30분, 재시작은 60분 간격을 둔다. 정기 작업은 별도로 처리한다. 복구 확인에 실패하면 30분 이상 대기한다.
- 노트북 `~/.local/state/ai-tg-memory/care.jsonl`에 시각, 메모리 수치, 조치와 결과를 기록한다. 복구 실패 알림만 VM의 기존 CodexP 봇을 사용한다. VM이 중단되면 점검과 알림이 지연된다.
- VM에서 `systemctl --user status ai-tg-care.timer`, `journalctl --user -u ai-tg-care.service`로 확인한다. 중지는 `systemctl --user disable --now ai-tg-care.timer`로 한다. 기존 메모리 수집은 계속된다.

VM 설치본은 `~/.local/lib/ai-tg-care/controller.py`, 노트북 설치본은 `~/.local/share/ai-tg-memory/host.py`에 있다. 모의 검사는 이 디렉터리에서 `python3 -B test_care.py`로 실행한다.

회신 직후 3분간 메모리 정리를 보류한다. 전용 Chrome의 가장 큰 프로세스가 2,560MiB 이상이면 같은 렌더러를 재사용하는 메모리 정리용 탭 갱신을 보류한다. 심각한 메모리 부족 시의 전용 브라우저 재시작 기준은 유지한다. 정리 후에는 3초 간격으로 5회 연속 대화방과 확장 상태를 확인해야 성공으로 기록한다.
