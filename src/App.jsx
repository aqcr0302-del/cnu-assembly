import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
} from "firebase/firestore";
import { db } from "./firebase";

const PAGE_SIZE = 20;

export default function App() {
  const [myNickname, setMyNickname] = useState("");
  const [myTopic, setMyTopic] = useState("학생총회");
  const [candidates, setCandidates] = useState([]);
  const [lastDoc, setLastDoc] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");
  const [loading, setLoading] = useState(false);

  // 무료 티어 보호: 실시간 리스너 대신 페이지네이션 조회
  const loadCandidates = async (reset = false) => {
    setLoading(true);
    try {
      const base = [
        collection(db, "participants"),
        where("status", "==", "waiting"),
        orderBy("createdAt", "asc"),
        limit(PAGE_SIZE),
      ];
      const q =
        !reset && lastDoc
          ? query(
              collection(db, "participants"),
              where("status", "==", "waiting"),
              orderBy("createdAt", "asc"),
              startAfter(lastDoc),
              limit(PAGE_SIZE)
            )
          : query(...base);

      const snap = await getDocs(q);
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

      setCandidates((prev) => (reset ? rows : [...prev, ...rows]));
      setLastDoc(snap.docs[snap.docs.length - 1] || null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (e) {
      setStatusMsg(`목록 불러오기 실패: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCandidates(true);
  }, []);

  // 대기열 등록
  const handleRegister = async (e) => {
    e.preventDefault();
    const nick = myNickname.trim();
    if (!nick) {
      setStatusMsg("닉네임이나 학번 뒤자리를 먼저 입력해줘.");
      return;
    }
    setLoading(true);
    try {
      const ref = doc(collection(db, "participants"));
      await runTransaction(db, async (tx) => {
        tx.set(ref, {
          nickname: nick,
          topic: myTopic,
          status: "waiting",
          matchedWith: null,
          createdAt: serverTimestamp(),
        });
      });
      setStatusMsg("대기열에 등록됐어. 목록을 새로고침해 봐.");
      await loadCandidates(true);
    } catch (e) {
      setStatusMsg(`등록 실패: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  // 중복 매칭 방지 트랜잭션 (1:1)
  const handleMatch = async (targetId) => {
    const nick = myNickname.trim();
    if (!nick) {
      setStatusMsg("매칭하려면 내 닉네임을 먼저 입력해줘.");
      return;
    }
    setLoading(true);
    try {
      const targetRef = doc(db, "participants", targetId);
      const matchRef = doc(collection(db, "matches"));

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(targetRef);
        if (!snap.exists()) throw new Error("상대방 정보가 없어.");
        const data = snap.data();
        if (data.status !== "waiting") {
          throw new Error("이미 다른 사람이 선점한 매칭이야.");
        }
        tx.update(targetRef, {
          status: "matched",
          matchedWith: nick,
          matchedAt: serverTimestamp(),
        });
        tx.set(matchRef, {
          targetId,
          targetNickname: data.nickname,
          requesterNickname: nick,
          createdAt: serverTimestamp(),
        });
      });

      setStatusMsg("1:1 매칭 완료! 중복 선점은 막았어.");
      await loadCandidates(true);
    } catch (e) {
      setStatusMsg(e.message || "매칭 실패");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 640, margin: "40px auto", padding: 16, fontFamily: "sans-serif" }}>
      <h1>충남대 학생총회 1:1 매칭</h1>

      <form onSubmit={handleRegister} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          value={myNickname}
          onChange={(e) => setMyNickname(e.target.value)}
          placeholder="내 닉네임 (예: 화공18_명재)"
          style={{ flex: 1, padding: 8 }}
        />
        <select value={myTopic} onChange={(e) => setMyTopic(e.target.value)} style={{ padding: 8 }}>
          <option value="학생총회">학생총회</option>
          <option value="동문교류">동문교류</option>
          <option value="진로상담">진로상담</option>
        </select>
        <button type="submit" disabled={loading} style={{ padding: "8px 14px" }}>
          대기 등록
        </button>
      </form>

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button onClick={() => loadCandidates(true)} disabled={loading} style={{ padding: "6px 12px" }}>
          새로고침
        </button>
        {statusMsg && <span style={{ alignSelf: "center", fontSize: 14 }}>{statusMsg}</span>}
      </div>

      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
        {candidates.map((item) => (
          <li
            key={item.id}
            style={{
              border: "1px solid #ddd",
              borderRadius: 8,
              padding: 12,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <strong>{item.nickname}</strong> · <span>{item.topic}</span>
            </div>
            <button onClick={() => handleMatch(item.id)} disabled={loading} style={{ padding: "6px 12px" }}>
              1:1 매칭
            </button>
          </li>
        ))}
      </ul>

      {hasMore && (
        <button
          onClick={() => loadCandidates(false)}
          disabled={loading}
          style={{ marginTop: 12, width: "100%", padding: 10 }}
        >
          더 보기
        </button>
      )}
    </div>
  );
}
