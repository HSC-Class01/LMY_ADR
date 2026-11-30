import { NextResponse } from "next/server";

export async function GET() {
  // Official MFDS / public-data API integration is intentionally fail-closed.
  // Add the approved API endpoint and service key after registering the data APIs.
  if (!process.env.MFDS_API_KEY && !process.env.DATA_GO_KR_API_KEY) {
    return NextResponse.json(
      {
        error:
          "공공데이터 API 인증키가 아직 연결되지 않았습니다. README의 API 연결 안내에 따라 인증키를 등록한 뒤 검색할 수 있습니다.",
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      error:
        "API 인증키는 등록되어 있지만 실제 서비스 엔드포인트 설정이 필요합니다. 공식 API 명세에 맞춰 연결을 완료해 주세요.",
    },
    { status: 501 }
  );
}
