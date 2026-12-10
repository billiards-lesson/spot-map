# 마이 스팟 지도 (Spot Map PWA)

[예쁜 길 내비](https://heyjyu.github.io/scenic-nav/)와 같은 지도 기반 PWA 웹앱입니다.
식당·상가 등 주변 시설 아이콘 없이 **내가 등록한 장소와 긴 메모(~반페이지 분량)만** 지도에 깔끔하게 띄우고,
모바일에서 엑셀/CSV 파일을 업로드해 **공용 사용자 모두에게 실시간으로 공유**할 수 있습니다.

## 주요 기능

1. **배민 스타일 로딩 화면 + 크롬 앱 설치(PWA)**
   - 크롬/사파리에서 "앱 설치" 또는 "홈 화면에 추가"로 설치한 뒤 실행하면 `splash.jpg` 전체 화면 로딩 페이지가 표시됩니다.
   - `manifest.json` + `sw.js` + `icon-192.png` / `icon-512.png` 포함.
2. **거리 반경 필터 & 깔끔한 지도 (`index.html`)**
   - 현재 위치(GPS), 주소 검색, 지도 터치로 기준 위치를 잡고 `1km / 3km / 5km / 10km / 20km / 50km / 전체` 반경으로 즉시 필터링할 수 있습니다.
   - 핀을 누르면 하단 시트에서 반페이지 분량의 메모를 편하게 읽고 네이버지도/카카오맵으로 바로 연결할 수 있습니다.
3. **모바일 파일 업로드 & 개별 관리 (`upload.html`)**
   - 스마트폰에서도 `.xlsx`, `.xls`, `.csv`, `.json` 파일을 선택하면 주소를 자동으로 좌표로 변환해 공용 지도에 저장합니다.
   - 샘플 양식 다운로드 및 개별 장소 추가/수정(지도 드래그 미세조정 포함)을 지원합니다.

---

## 배포 및 공용 실시간 공유(Firebase) 연결 방법

### 1단계: Firebase 공용 DB 연결 (모바일 업로드 즉시 공용 반영)
1. [Firebase 콘솔](https://console.firebase.google.com/)에서 프로젝트 생성 (무료 Spark 요금제).
2. 좌측 메뉴 **빌드 > Firestore Database** → **데이터베이스 만들기** (위치: `asia-northeast3` 서울 권장).
3. **규칙(Rules)** 탭에 이 폴더의 `firestore.rules` 내용을 붙여넣고 **게시**합니다.
4. **프로젝트 설정(톱니바퀴) > 내 앱 > 웹(`</>`) 앱 추가** 후 표시되는 `firebaseConfig` 값을 `firebase-config.js`의 `firebase: { ... }` 안에 붙여넣습니다.

### 2단계: GitHub Pages 배포
`heyjyu.github.io` 계정에 새 저장소(예: `spot-map`)를 만들고 이 폴더의 파일들을 푸시한 뒤,
GitHub 저장소 **Settings > Pages > Source: Deploy from a branch (`main` / `(root)`)** 를 켜면
`https://heyjyu.github.io/spot-map/` 으로 바로 접속 및 크롬 앱 설치가 가능합니다.
