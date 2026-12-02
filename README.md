# 체험단 모아보기

네이버 블로거를 위한 체험단 추천 웹앱입니다. 여러 체험단 사이트의 공고를 한 화면에서 배송/방문으로 나눠 보고, 선호 카테고리와 사는 구 기준으로 추천합니다.

- 기술: HTML, CSS, JS (`index.html` 한 파일). 로그인·DB 없음.
- 저장: 설정과 확인/신청 기록은 브라우저 localStorage에만 저장됩니다.
- 수집기를 돌리기 전에는 **샘플 데이터**를 보여줍니다. 수집기를 돌리면 `data/listings.js`가 생기고 앱이 실제 공고를 보여줍니다.
- 수집 중인 사이트: 택배의여왕, 뷰티의여왕, 디너의여왕, 리뷰노트. 나머지는 앱의 ‘사이트 바로가기’로 연결돼요.

## 실행

`index.html`을 브라우저로 열면 됩니다.

## 공고 수집 (Windows PC)

필요한 것: [Node.js](https://nodejs.org/) 18 이상 (LTS 설치).

1. 이 폴더에서 `run-collector.bat`을 더블클릭하면 공고를 모아 `data/listings.js`에 저장해요. 기록은 `data/collect-log.txt`에 남아요.
2. `index.html`을 Chrome으로 열면 실제 공고가 보여요.
3. 매일 아침 자동으로 돌리려면 명령 프롬프트에서 아래를 한 번 실행하세요 (경로는 이 폴더 위치로 바꾸기).

```
schtasks /create /tn "체험단 공고 수집" /tr "C:\경로\run-collector.bat" /sc daily /st 07:30
```

수집기는 요청 사이에 1.5초씩 쉬며, 각 사이트의 robots.txt가 막지 않은 공고 목록 페이지만 읽어요.

## 문서

- [앱 계획](docs/app-plan.md)
- [실제 공고 수집 가능 여부 점검](docs/data-collection-check.md)
