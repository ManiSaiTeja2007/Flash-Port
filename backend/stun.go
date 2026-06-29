package main

import (
	"encoding/binary"
	"fmt"
	"net"
	"time"
)

// GetPublicAddr queries a STUN server for public IP address and port
func GetPublicAddr(stunServer string) (string, error) {
	raddr, err := net.ResolveUDPAddr("udp", stunServer)
	if err != nil {
		return "", err
	}
	conn, err := net.ListenUDP("udp", nil)
	if err != nil {
		return "", err
	}
	defer conn.Close()

	packet := make([]byte, 20)
	binary.BigEndian.PutUint16(packet[0:2], 0x0001)
	binary.BigEndian.PutUint16(packet[2:4], 0x0000)
	binary.BigEndian.PutUint32(packet[4:8], 0x2112A442)
	for i := 8; i < 20; i++ {
		packet[i] = byte(i)
	}

	_, err = conn.WriteToUDP(packet, raddr)
	if err != nil {
		return "", err
	}

	conn.SetReadDeadline(time.Now().Add(500 * time.Millisecond))
	buf := make([]byte, 1024)
	n, _, err := conn.ReadFromUDP(buf)
	if err != nil {
		return "", err
	}

	if n < 20 {
		return "", fmt.Errorf("invalid STUN response length")
	}

	msgType := binary.BigEndian.Uint16(buf[0:2])
	if msgType != 0x0101 {
		return "", fmt.Errorf("invalid STUN response type")
	}

	offset := 20
	for offset < n {
		if offset+4 > n {
			break
		}
		attrType := binary.BigEndian.Uint16(buf[offset : offset+2])
		attrLen := int(binary.BigEndian.Uint16(buf[offset+2 : offset+4]))
		offset += 4
		if offset+attrLen > n {
			break
		}
		attrValue := buf[offset : offset+attrLen]
		offset += attrLen

		if attrType == 0x0001 {
			if attrLen < 8 {
				continue
			}
			family := attrValue[1]
			port := binary.BigEndian.Uint16(attrValue[2:4])
			var ip net.IP
			if family == 1 {
				ip = attrValue[4:8]
			} else if family == 2 {
				ip = attrValue[4:20]
			}
			if ip != nil {
				return fmt.Sprintf("%s:%d", ip.String(), port), nil
			}
		} else if attrType == 0x0020 {
			if attrLen < 8 {
				continue
			}
			family := attrValue[1]
			xport := binary.BigEndian.Uint16(attrValue[2:4])
			port := xport ^ 0x2112
			var ip net.IP
			if family == 1 {
				xip := binary.BigEndian.Uint32(attrValue[4:8])
				ipVal := xip ^ 0x2112A442
				ipBytes := make([]byte, 4)
				binary.BigEndian.PutUint32(ipBytes, ipVal)
				ip = ipBytes
			}
			if ip != nil {
				return fmt.Sprintf("%s:%d", ip.String(), port), nil
			}
		}
	}
	return "", fmt.Errorf("mapped address attribute not found")
}
