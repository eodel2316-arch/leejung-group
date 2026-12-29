// 이정 그룹 앱 설정
// API_URL: 주 저장소(그룹앱_기록) 웹앱 주소, SAL_URL: 급여 저장소(그룹앱_급여) 웹앱 주소.
// 시험은 tools/mock 의 가짜 저장소로 한다(실제 시트·드라이브에 닿지 않음).
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbworw_1T-2fD2nGlesrcTJCkgmF3NDkrAwLJi2CC4g9p27Ppjk02ZP-crOnFWZNZS9UeA/exec',
  SAL_URL: 'https://script.google.com/macros/s/AKfycbypmXDDhipHCPA3wEkQ47ZBKDEzomV5Z_5eHdOLdNPrvW8gvFW-V9DtGSR7_S9MOzP0/exec',
  API_TIMEOUT_MS: 90000,
  // 지금 쓰는 두 앱(같은 주소 아래라 로그인을 넘겨줄 수 있음)
  SILSA_PAGE: '/leejung-silsa/',
  SILSA_API: 'https://script.google.com/macros/s/AKfycbzlxXhActt5FZ5btUbrCZ60IRVF4bKgzOYI0AsaBvTgKXtDSz6x5QDL-j_qBKo8izKaUw/exec',
  INSPECT_PAGE: '/leejung-inspect/',
  INSPECT_API: 'https://script.google.com/macros/s/AKfycbwUUWDEo6dqvZld3EL-8SzrP_J_08FdfCZa9Fu4ev_RKz60IegoocKHOpqQ6xKFbest/exec',
  BRIDGE_LOGIN: true, // 그룹 앱 로그인 때 두 앱에도 같은 비밀번호로 로그인해 둠(세 저장소 비밀번호를 맞춘 뒤 켬)
  SAL_IDLE_MIN: 30,   // 급여 화면은 30분 뒤 닫고 다시 물음
  // 저장소에 닿기 전에도 로그인 화면에 매장을 보여 주려고 둔 목록(저장소 목록이 오면 그것을 쓰되, 매장 이름은 여기 적힌 것으로 보여 줌)
  STORES: [
    ['samsung', '해봉 삼성점'], ['mugyo', '해봉 무교점'], ['yeouido', '해봉 여의도점'], ['sicheong', '해봉 시청점'], ['mokdong', '해봉 목동점'],
    ['mapo', '해봉 숙성육관 마포점'], ['centerone', '뚝심한우 센터원점'], ['seolleung', '뚝심한우 선릉역점'], ['wootap', '뚝심한우 우탭 강남점'],
    ['daesong', '대송참숯 여의도점'], ['gwanghwamun', '대송참숯 광화문점'], ['ungarden', '유엔가든 역삼점'], ['noransang', '노란상소갈비 역삼점']
  ]
};
