// Package signaling is our "matchmaker". Browsers connect over a WebSocket,
// join a room, and the hub relays WebRTC setup notes (SDP offers/answers and
// ICE candidates) between them. Media never passes through here.
//
// Read docs/learnings/03-signaling.md for the full protocol walkthrough.
package signaling

import "encoding/json"

// ProtocolVersion is sent in every message ("v"). If we ever change the
// message format in a breaking way, we bump this so old tabs can be told to reload.
const ProtocolVersion = 1

// Message types. Direction: C→S = client to server, S→C = server to client.
const (
	TypeJoin   = "join"   // C→S  {name}            "put me in this room"
	TypeLeave  = "leave"  // C→S  {}                "I'm leaving"
	TypeJoined = "joined" // S→C  {selfId, peers}   "you're in; these people are already here"

	TypePeerJoined = "peer-joined" // S→C {id, name}  "someone new arrived (they will send you an offer)"
	TypePeerLeft   = "peer-left"   // S→C {id}        "someone left; close your connection to them"

	// Relayed as-is from one peer to another (client must set "to").
	TypeOffer        = "offer"         // SDP offer
	TypeAnswer       = "answer"        // SDP answer
	TypeIceCandidate = "ice-candidate" // one ICE candidate

	TypeError = "error" // S→C {code, message}
)

// Message is the envelope for everything sent over the signaling WebSocket.
//
//	{"v":1,"type":"offer","to":"<peerId>","payload":{"type":"offer","sdp":"v=0..."}}
type Message struct {
	V       int             `json:"v"`
	Type    string          `json:"type"`
	RoomID  string          `json:"roomId,omitempty"`
	From    string          `json:"from,omitempty"` // always set by the SERVER, never trusted from clients
	To      string          `json:"to,omitempty"`
	Payload json.RawMessage `json:"payload,omitempty"` // kept raw: the server doesn't need to understand SDP
}

// relayable lists message types the server forwards without inspecting.
var relayable = map[string]bool{
	TypeOffer:        true,
	TypeAnswer:       true,
	TypeIceCandidate: true,
}

// ---- payloads -------------------------------------------------------------

type JoinPayload struct {
	Name string `json:"name"`
}

type PeerInfo struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type JoinedPayload struct {
	SelfID string     `json:"selfId"`
	Peers  []PeerInfo `json:"peers"`
}

type PeerLeftPayload struct {
	ID string `json:"id"`
}

type ErrorPayload struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// Error codes sent to clients.
const (
	ErrBadMessage    = "bad_message"
	ErrRoomFull      = "room_full"
	ErrNotInRoom     = "not_in_room"
	ErrAlreadyJoined = "already_joined"
	ErrPeerNotFound  = "peer_not_found"
	ErrUnsupported   = "unsupported_version"
)

// newMessage builds a server→client message with a typed payload.
func newMessage(msgType, roomID string, payload any) []byte {
	m := Message{V: ProtocolVersion, Type: msgType, RoomID: roomID}
	if payload != nil {
		raw, _ := json.Marshal(payload) // our own structs: cannot fail
		m.Payload = raw
	}
	b, _ := json.Marshal(m)
	return b
}
