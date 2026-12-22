package signaling

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

// newTestServer starts a real HTTP server with a /ws endpoint backed by a hub.
func newTestServer(t *testing.T, maxPeers int) (*Hub, string) {
	t.Helper()
	hub := NewHub(maxPeers)
	up := websocket.Upgrader{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := up.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		NewClient(uuid.NewString(), hub, conn).Run()
	}))
	t.Cleanup(srv.Close)
	return hub, "ws" + strings.TrimPrefix(srv.URL, "http")
}

func dial(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

func send(t *testing.T, c *websocket.Conn, m Message) {
	t.Helper()
	m.V = ProtocolVersion
	if err := c.WriteJSON(m); err != nil {
		t.Fatalf("write: %v", err)
	}
}

// expect reads the next message and checks its type.
func expect(t *testing.T, c *websocket.Conn, wantType string) Message {
	t.Helper()
	_ = c.SetReadDeadline(time.Now().Add(2 * time.Second))
	var m Message
	if err := c.ReadJSON(&m); err != nil {
		t.Fatalf("read (waiting for %q): %v", wantType, err)
	}
	if m.Type != wantType {
		t.Fatalf("got type %q, want %q (payload %s)", m.Type, wantType, m.Payload)
	}
	return m
}

func joinPayload(name string) json.RawMessage {
	b, _ := json.Marshal(JoinPayload{Name: name})
	return b
}

func TestOneToOneCallFlow(t *testing.T) {
	hub, url := newTestServer(t, 2)

	// Alice joins an empty room.
	alice := dial(t, url)
	send(t, alice, Message{Type: TypeJoin, RoomID: "r1", Payload: joinPayload("Alice")})
	var aj JoinedPayload
	_ = json.Unmarshal(expect(t, alice, TypeJoined).Payload, &aj)
	if len(aj.Peers) != 0 {
		t.Fatalf("alice should see an empty room, got %v", aj.Peers)
	}

	// Bob joins: he sees Alice, Alice is told about Bob.
	bob := dial(t, url)
	send(t, bob, Message{Type: TypeJoin, RoomID: "r1", Payload: joinPayload("Bob")})
	var bj JoinedPayload
	_ = json.Unmarshal(expect(t, bob, TypeJoined).Payload, &bj)
	if len(bj.Peers) != 1 || bj.Peers[0].ID != aj.SelfID || bj.Peers[0].Name != "Alice" {
		t.Fatalf("bob should see alice, got %+v", bj.Peers)
	}
	var pj PeerInfo
	_ = json.Unmarshal(expect(t, alice, TypePeerJoined).Payload, &pj)
	if pj.ID != bj.SelfID {
		t.Fatalf("alice told about wrong peer: %+v", pj)
	}

	// Bob (newcomer) sends an offer to Alice; server stamps "from".
	sdp := json.RawMessage(`{"type":"offer","sdp":"v=0..."}`)
	send(t, bob, Message{Type: TypeOffer, To: aj.SelfID, From: "spoofed", Payload: sdp})
	offer := expect(t, alice, TypeOffer)
	if offer.From != bj.SelfID {
		t.Fatalf("from should be bob's real id %q, got %q", bj.SelfID, offer.From)
	}
	if string(offer.Payload) != string(sdp) {
		t.Fatalf("payload changed in transit: %s", offer.Payload)
	}

	// Alice answers.
	send(t, alice, Message{Type: TypeAnswer, To: bj.SelfID, Payload: json.RawMessage(`{"type":"answer","sdp":"v=0..."}`)})
	expect(t, bob, TypeAnswer)

	// A third person can't join a 1:1 room.
	carol := dial(t, url)
	send(t, carol, Message{Type: TypeJoin, RoomID: "r1", Payload: joinPayload("Carol")})
	var e ErrorPayload
	_ = json.Unmarshal(expect(t, carol, TypeError).Payload, &e)
	if e.Code != ErrRoomFull {
		t.Fatalf("want room_full, got %+v", e)
	}

	// Bob hangs up: Alice gets peer-left.
	bob.Close()
	var pl PeerLeftPayload
	_ = json.Unmarshal(expect(t, alice, TypePeerLeft).Payload, &pl)
	if pl.ID != bj.SelfID {
		t.Fatalf("wrong peer-left id: %+v", pl)
	}

	if rooms, peers := hub.Stats(); rooms != 1 || peers != 1 {
		t.Fatalf("want 1 room / 1 peer, got %d / %d", rooms, peers)
	}
}

func TestRelayRequiresRoomAndValidTarget(t *testing.T) {
	_, url := newTestServer(t, 2)
	c := dial(t, url)

	send(t, c, Message{Type: TypeOffer, To: "nobody"})
	var e ErrorPayload
	_ = json.Unmarshal(expect(t, c, TypeError).Payload, &e)
	if e.Code != ErrNotInRoom {
		t.Fatalf("want not_in_room, got %+v", e)
	}

	send(t, c, Message{Type: TypeJoin, RoomID: "r", Payload: joinPayload("X")})
	expect(t, c, TypeJoined)
	send(t, c, Message{Type: TypeOffer, To: "nobody"})
	_ = json.Unmarshal(expect(t, c, TypeError).Payload, &e)
	if e.Code != ErrPeerNotFound {
		t.Fatalf("want peer_not_found, got %+v", e)
	}
}

func TestRejectsWrongProtocolVersion(t *testing.T) {
	_, url := newTestServer(t, 2)
	c := dial(t, url)
	_ = c.WriteJSON(map[string]any{"v": 99, "type": "join"})
	var e ErrorPayload
	_ = json.Unmarshal(expect(t, c, TypeError).Payload, &e)
	if e.Code != ErrUnsupported {
		t.Fatalf("want unsupported_version, got %+v", e)
	}
}
