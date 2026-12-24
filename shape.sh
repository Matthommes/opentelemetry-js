tc qdisc del dev lo root 2>/dev/null
tc qdisc add dev lo root handle 1: htb default 10
tc class add dev lo parent 1: classid 1:10 htb rate 10gbit
tc class add dev lo parent 1: classid 1:20 htb rate 2mbit ceil 2mbit
for p in 8101 8102 8103 8104; do tc filter add dev lo parent 1: protocol ip u32 match ip dport $p 0xffff flowid 1:20; done
