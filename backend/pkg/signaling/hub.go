package signaling

import (
	"encoding/json"
	"strings"
	"sync"

	logger "github.com/sirupsen/logrus"
)

// Hub keeps track of rooms and who is in them, and routes messages.
//
// All room state is protected by one mutex. That is simple and fast enough
// for thousands of peers: we only hold the lock while touching maps and
// queueing bytes, never while doing network I/O (writePump does that).
type Hub struct {
	mu       sync.Mutex
	rooms    map[string]map[string]*Client // roomID -> peerID -> client
	maxPeers int
}

// NewHub creates a hub. maxPeers limits people per room (2 = 1:1 calls in Phase 1).
func NewHub(maxPeers int) *Hub {
	if maxPeers < 2 {
		maxPeers = 2
	}
	return &Hub{rooms: make(map[string]map[string]*Client), maxPeers: maxPeers}
}

// HandleMessage is called by a client's readPump for every incoming message.
func (h *Hub) HandleMessage(c *Client, data []byte) {
	var msg Message
	if err := json.Unmarshal(data, &msg); err != nil {
		h.sendError(c, ErrBadMessage, "invalid JSON")
		return
	}
	if msg.V != ProtocolVersion {
		h.sendError(c, ErrUnsupported, "unsupported protocol version, please reload")
		return
	}

	log := logger.WithFields(logger.Fields{"peer": c.ID, "type": msg.Type})

	switch {
	case msg.Type == TypeJoin:
		h.join(c, msg)
	case msg.Type == TypeLeave:
		h.Disconnect(c)
	case relayable[msg.Type]:
		h.relay(c, msg)
	default:
		log.Debug("unknown message type")
		h.sendError(c, ErrBadMessage, "unknown message type: "+msg.Type)
	}
}

// join puts a client in a room and tells everyone about it.
//
// Who calls whom? The NEWCOMER sends offers to everyone already in the room;
// existing peers just wait for those offers. This rule means two peers never
// send offers to each other at the same time (a problem called "glare").
func (h *Hub) join(c *Client, msg Message) {
	roomID := strings.TrimSpace(msg.RoomID)
	var p JoinPayload
	_ = json.Unmarshal(msg.Payload, &p)
	name := strings.TrimSpace(p.Name)

	if roomID == "" || len(roomID) > 64 {
		h.sendError(c, ErrBadMessage, "roomId is required (max 64 chars)")
		return
	}
	if name == "" {
		name = "Guest"
	}
	if len(name) > 40 {
		name = name[:40]
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	if c.closed {
		return // connection is shutting down
	}
	if c.roomID != "" {
		c.enqueue(newMessage(TypeError, c.roomID, ErrorPayload{ErrAlreadyJoined, "already in a room"}))
		return
	}

	room := h.rooms[roomID]
	if room == nil {
		room = make(map[string]*Client)
		h.rooms[roomID] = room
	}
	if len(room) >= h.maxPeers {
		c.enqueue(newMessage(TypeError, roomID, ErrorPayload{ErrRoomFull, "room is full"}))
		return
	}

	// 1. Tell the newcomer who is already here.
	peers := make([]PeerInfo, 0, len(room))
	for _, other := range room {
		peers = append(peers, PeerInfo{ID: other.ID, Name: other.Name})
	}

	c.Name = name
	c.roomID = roomID
	room[c.ID] = c

	c.enqueue(newMessage(TypeJoined, roomID, JoinedPayload{SelfID: c.ID, Peers: peers}))

	// 2. Tell everyone else a new peer arrived.
	announce := newMessage(TypePeerJoined, roomID, PeerInfo{ID: c.ID, Name: name})
	for id, other := range room {
		if id != c.ID {
			other.enqueue(announce)
		}
	}

	logger.WithFields(logger.Fields{"room": roomID, "peer": c.ID, "name": name, "size": len(room)}).Info("peer joined")
}

// relay forwards offer/answer/ice-candidate to exactly one other peer in the
// same room. The server stamps "from" so a client can't pretend to be someone else.
func (h *Hub) relay(c *Client, msg Message) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if c.roomID == "" {
		c.enqueue(newMessage(TypeError, "", ErrorPayload{ErrNotInRoom, "join a room first"}))
		return
	}
	target := h.rooms[c.roomID][msg.To]
	if target == nil || target == c {
		c.enqueue(newMessage(TypeError, c.roomID, ErrorPayload{ErrPeerNotFound, "peer not in room: " + msg.To}))
		return
	}

	out := Message{V: ProtocolVersion, Type: msg.Type, RoomID: c.roomID, From: c.ID, To: target.ID, Payload: msg.Payload}
	b, _ := json.Marshal(out)
	target.enqueue(b)

	logger.WithFields(logger.Fields{"room": c.roomID, "from": c.ID, "to": target.ID, "type": msg.Type}).Debug("relayed")
}

// Disconnect removes a client from its room (if any), tells the others, and
// closes its outgoing queue. Safe to call more than once.
func (h *Hub) Disconnect(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if c.roomID != "" {
		roomID := c.roomID
		room := h.rooms[roomID]
		delete(room, c.ID)
		c.roomID = ""

		left := newMessage(TypePeerLeft, roomID, PeerLeftPayload{ID: c.ID})
		for _, other := range room {
			other.enqueue(left)
		}
		if len(room) == 0 {
			delete(h.rooms, roomID) // last one out turns off the lights
		}
		logger.WithFields(logger.Fields{"room": roomID, "peer": c.ID, "size": len(room)}).Info("peer left")
	}
	c.closeSend()
}

// Stats returns a snapshot for debugging/health: room count and total peers.
func (h *Hub) Stats() (rooms, peers int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, r := range h.rooms {
		peers += len(r)
	}
	return len(h.rooms), peers
}

func (h *Hub) sendError(c *Client, code, message string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	c.enqueue(newMessage(TypeError, c.roomID, ErrorPayload{Code: code, Message: message}))
}
